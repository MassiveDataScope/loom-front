import type { Schedule } from "../core/timer.js";
import { ActivityPace } from "./activity-pace.js";
import { Countdown } from "./countdown.js";
import type { PersonActivity } from "./person-activity.js";
import type { SessionClock, SessionTime } from "./session-clock.js";
import { TimeLimit } from "./time-limit.js";

/** What the closing warning is drawn from. */
export interface SessionExpirySnapshot {
  readonly isWarning: boolean;
  /** Whole seconds until the session closes, while warning; 0 otherwise. */
  readonly secondsLeft: number;
  /** `false` when the maximum length, not the lack of use, is what is running out. */
  readonly canExtend: boolean;
  readonly isExtending: boolean;
}

export interface ExpiryWatchOptions {
  readonly clock: SessionClock;
  readonly activity: PersonActivity;
  readonly warnMs: number;
  readonly extendEveryMs: number;
  readonly now: () => number;
  /** @returns The function that cancels the call. */
  readonly schedule: Schedule;
  show(snapshot: SessionExpirySnapshot): void;
  /** Whether the browser's credential is still this session's: if not, the clock would speak of another's. */
  isCurrent(): boolean;
  /** The server's clock no longer counts for this session: the session is to find out for itself. */
  reportEnd(): void;
}

/** On returning to the page, the server is asked only if it has not confirmed the session for this long. */
const RETURN_AFTER_MS = 5 * 60_000;
/** While warning, a return asks again only if the last answer is older than this. */
const ANSWER_FRESH_MS = 10_000;
const CALL_LIMIT_MS = 10_000;
/** After a call that brought no answer, how long activity waits before it may ask again. */
const RETRY_AFTER_MS = 30_000;
/** The last stretch of a warning, when the server is asked once more in case another tab extended. */
const LAST_MINUTE_MS = 60_000;

/** What has been asked of the server. `byPerson`: the person said they are there, and waits to see it work. */
type Question =
  | { readonly kind: "none" }
  | { readonly kind: "asking"; readonly byPerson: boolean }
  | { readonly kind: "unanswered"; readonly since: number };

/**
 * Watches the time of one session, from its opening to its end. It asks the server only at a moment that calls for
 * it: the opening, the person's activity, the warning falling due, their return, and the end of the count.
 */
export class ExpiryWatch {
  private readonly stopped = new AbortController();
  private readonly limit: TimeLimit;
  private readonly leave: readonly (() => void)[];
  private readonly countdown: Countdown;
  private readonly pace: ActivityPace;
  /** Only the answer to the latest one counts. */
  private question: Question = { kind: "none" };
  private confirmedAt = -Infinity;
  // Two marks and not one state: each is cleared at its own moment.
  private hasAskedLastMinute = false;
  private hasAskedAtEnd = false;
  private cancelNext: (() => void) | null = null;

  constructor(private readonly options: ExpiryWatchOptions) {
    const { activity, now, schedule } = options;
    this.limit = new TimeLimit(CALL_LIMIT_MS, schedule);
    this.countdown = new Countdown(now, options.warnMs);
    const tellServer = () => void this.ask("extend");
    this.pace = new ActivityPace({ everyMs: options.extendEveryMs, now, schedule, tellServer });
    this.leave = [activity.onActivity(() => this.heed()), activity.onReturn(() => this.comeBack())];
    if (activity.isVisible) void this.ask("loadTime");
  }

  stop(): void {
    this.stopped.abort();
    for (const leave of this.leave) leave();
    this.cancelNext?.();
    this.pace.stop();
  }

  /** Something else heard from the server that the session goes on. */
  confirm(): void {
    this.confirmedAt = this.options.now();
  }

  extend(): void {
    if (!this.countdown.canExtend || this.isExtending) return;
    this.question = { kind: "asking", byPerson: true };
    this.publish();
    void this.ask("extend");
  }

  dismiss(): void {
    if (!this.countdown.dismiss()) return;
    this.publish();
    this.arrange();
  }

  private get isAsking(): boolean {
    return this.question.kind === "asking";
  }

  private get isExtending(): boolean {
    return this.question.kind === "asking" && this.question.byPerson;
  }

  /** Runs on every movement of the pointer: it must stay cheap. */
  private heed(): void {
    const { countdown } = this;
    if (countdown.left === 0) return this.heedPastEnd();
    // Brushing the mouse must not answer a warning nobody has read.
    if (countdown.isWarning) return;
    const isWarningDue = countdown.isShort && !countdown.isDismissed;
    if (!countdown.isFixed) this.pace.note();
    if (isWarningDue) this.assess();
    else if (!countdown.isFixed) this.pace.tell();
  }

  /** As after a sleep: the server is asked before anything else, once, and again some time after it failed to answer. */
  private heedPastEnd(): void {
    const { question } = this;
    if (question.kind === "unanswered" && this.options.now() - question.since >= RETRY_AFTER_MS) {
      this.hasAskedAtEnd = false;
    }
    if (!this.hasAskedAtEnd) this.assess();
  }

  private comeBack(): void {
    if (!this.options.activity.isVisible) return;
    this.hasAskedAtEnd = false;
    if (this.countdown.left === 0) return this.assess();
    if (this.isAsking) return;
    const age = this.options.now() - this.confirmedAt;
    if (age >= RETURN_AFTER_MS || (this.countdown.isWarning && age >= ANSWER_FRESH_MS)) {
      void this.ask("loadTime");
      return;
    }
    this.assess();
  }

  /** Reads the count. It may be stale, so a warning it calls for is first put to the server. */
  private assess(): void {
    const { left, isShort, isWarning, isDismissed, canExtend } = this.countdown;
    if (!isShort) return this.rest();
    if (left === 0) return this.reachEnd();
    if (isWarning) {
      if (this.isLastMinuteCheckDue(left)) {
        this.hasAskedLastMinute = true;
        void this.ask("loadTime");
      }
      this.publish();
      this.arrange();
      return;
    }
    if (isDismissed) return this.arrange();
    // Nothing is arranged: the answer under way goes on from here, and in a hidden page, coming back to it.
    if (!this.isFree()) return;
    void this.ask(this.pace.hasRecentActivity && canExtend ? "extend" : "loadTime");
  }

  private isLastMinuteCheckDue(left: number): boolean {
    const isOld = this.options.now() - this.confirmedAt >= ANSWER_FRESH_MS;
    return !this.hasAskedLastMinute && this.countdown.canExtend && left <= LAST_MINUTE_MS && isOld && this.isFree();
  }

  private isFree(): boolean {
    return !this.isAsking && this.options.activity.isVisible;
  }

  /** The count is over, and only the server can say the session is. */
  private reachEnd(): void {
    this.countdown.warn();
    this.publish();
    this.cancelNext?.();
    if (this.hasAskedAtEnd || !this.isFree()) return;
    this.hasAskedAtEnd = true;
    void this.ask("loadTime");
  }

  private async ask(call: keyof SessionClock): Promise<void> {
    // What the person asked for is still under way when another question takes its place.
    const question: Question = { kind: "asking", byPerson: this.isExtending };
    this.question = question;
    if (call === "extend") this.pace.startInterval();
    const time = await this.timeFrom(call);
    if (this.stopped.signal.aborted || this.question !== question) return;
    this.question = { kind: "none" };
    if (time === undefined) this.holdOff();
    if (time === null) this.giveUp();
    if (time) this.take(time);
    this.settle(call);
  }

  /** @returns `null` when there is no session, or no longer this one; `undefined` when it cannot be known. */
  private async timeFrom(operation: keyof SessionClock): Promise<SessionTime | null | undefined> {
    if (!this.options.isCurrent()) return null;
    const call = (signal: AbortSignal) => this.options.clock[operation](signal);
    const time = await this.limit.run(call, this.stopped.signal).catch(() => undefined);
    // A refusal too may be because the credential changed meanwhile.
    return this.options.isCurrent() ? time : null;
  }

  /** The count is over whatever the session finds out: if it cannot, what is shown must not go on as if nothing. */
  private giveUp(): void {
    this.countdown.runOut();
    this.question = { kind: "unanswered", since: this.options.now() };
    this.hasAskedAtEnd = true;
    this.options.reportEnd();
  }

  /** An unanswered question does not count as an extension, but activity must not press a server in trouble. */
  private holdOff(): void {
    this.question = { kind: "unanswered", since: this.options.now() };
    this.pace.retryAfter(RETRY_AFTER_MS);
  }

  private take({ idleSeconds, maxSeconds }: SessionTime): void {
    const seconds = Math.min(idleSeconds, maxSeconds);
    if (!Number.isFinite(seconds)) return;
    this.confirm();
    this.countdown.take(this.confirmedAt + Math.max(0, seconds) * 1000, maxSeconds > idleSeconds);
    if (this.countdown.left > 0) this.hasAskedAtEnd = false;
    if (!this.countdown.isShort) this.hasAskedLastMinute = false;
  }

  /** Shows what the latest answer, or the lack of one, leaves. */
  private settle(answered?: keyof SessionClock): void {
    const { countdown } = this;
    if (countdown.left === 0) return this.reachEnd();
    if (!countdown.isShort) return this.rest();
    if (this.isSomebodyThere && answered !== "extend") {
      // They did something before any warning showed: extend rather than warn somebody who is there. Not right
      // after extending: with a session shorter than the warning, or a server that hangs, it would never stop.
      void this.ask("extend");
      return;
    }
    countdown.warn();
    this.publish();
    this.arrange();
  }

  /** There is time left: nothing to say until the warning falls due. */
  private rest(): void {
    this.countdown.calm();
    this.publish();
    this.arrange();
  }

  /** Whether the person did something, with no warning on screen, that can still extend the session. */
  private get isSomebodyThere(): boolean {
    return !this.countdown.isWarning && this.countdown.canExtend && this.pace.hasRecentActivity;
  }

  /** The one timer of the count: the warning falling due, or the next second of a warning. */
  private arrange(): void {
    this.cancelNext?.();
    this.cancelNext = null;
    // A listener may have ended the session on being told.
    if (this.stopped.signal.aborted) return;
    const delay = this.countdown.untilNextMs;
    if (delay !== null) this.cancelNext = this.options.schedule(() => this.assess(), delay);
  }

  private publish(): void {
    const { isWarning, left, canExtend } = this.countdown;
    const secondsLeft = isWarning ? Math.ceil(left / 1000) : 0;
    this.options.show({ isWarning, secondsLeft, canExtend, isExtending: this.isExtending });
  }
}
