import { AbortRace } from "../core/abort-race.js";
import { LinkedAbort } from "../core/linked-abort.js";
import type { PersonActivity } from "./person-activity.js";
import type { SessionClock, SessionTime } from "./session-clock.js";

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
  readonly schedule: (callback: () => void, delayMs: number) => () => void;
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
/** A timer of a hidden page may fire this late; activity older than the interval and this is from before a sleep. */
const TIMER_SLACK_MS = 60_000;

/**
 * Watches the time of one session, from its opening to its end. It asks the server only at a moment that calls for
 * it: the opening, the person's activity, the warning falling due, their return, and the end of the count.
 */
export class ExpiryWatch {
  private readonly stopped = new AbortController();
  private readonly leave: readonly (() => void)[];
  private endsAt: number | null = null;
  private canExtend = false;
  private confirmedAt = -Infinity;
  /** From when activity may extend again. */
  private extendsFrom = -Infinity;
  /** When the latest question went unanswered; `null` once one is answered or under way. */
  private failedAt: number | null = null;
  /** Activity not yet told to the server. */
  private activeAt: number | null = null;
  private isWarning = false;
  private isDismissed = false;
  private isExtending = false;
  private isAsking = false;
  private hasAskedLastMinute = false;
  private hasAskedAtEnd = false;
  /** Only the answer to the latest question counts. */
  private asked = 0;
  private cancelNext: (() => void) | null = null;
  private cancelTrailing: (() => void) | null = null;

  constructor(private readonly options: ExpiryWatchOptions) {
    const { activity } = options;
    this.leave = [activity.onActivity(() => this.heed()), activity.onReturn(() => this.comeBack())];
    if (activity.isVisible) void this.ask("loadTime");
  }

  stop(): void {
    this.stopped.abort();
    for (const leave of this.leave) leave();
    this.cancelNext?.();
    this.cancelTrailing?.();
  }

  /** Something else heard from the server that the session goes on. */
  confirm(): void {
    this.confirmedAt = this.options.now();
  }

  extend(): void {
    if (!this.canExtend || this.isExtending) return;
    this.isExtending = true;
    this.publish();
    void this.ask("extend");
  }

  dismiss(): void {
    if (!this.isWarning || this.canExtend) return;
    this.isDismissed = true;
    this.isWarning = false;
    this.publish();
    this.arrange();
  }

  /** Activity the server has not been told of, unless it is from before a sleep: that keeps no session open. */
  private get hasRecentActivity(): boolean {
    const age = this.options.now() - (this.activeAt ?? -Infinity);
    return age <= this.options.extendEveryMs + TIMER_SLACK_MS;
  }

  private get left(): number {
    return this.endsAt === null ? Infinity : Math.max(0, this.endsAt - this.options.now());
  }

  /** Runs on every movement of the pointer: it must stay cheap. */
  private heed(): void {
    const { left } = this;
    // Past the end, as after a sleep: ask before anything else.
    if (left === 0) {
      if (this.failedAt !== null && this.options.now() - this.failedAt >= RETRY_AFTER_MS) this.hasAskedAtEnd = false;
      if (!this.hasAskedAtEnd) this.assess();
      return;
    }
    // Brushing the mouse must not answer a warning nobody has read.
    if (this.isWarning) return;
    const isShort = left <= this.options.warnMs && !this.isDismissed;
    if (this.endsAt !== null && !this.canExtend) {
      if (isShort) this.assess();
      return;
    }
    this.activeAt = this.options.now();
    if (isShort) this.assess();
    else this.sendActivity();
  }

  /** Now if the interval allows, else once when it ends, so the last activity of an interval is not lost. */
  private sendActivity(): void {
    if (!this.hasRecentActivity || this.cancelTrailing) return;
    const wait = this.extendsFrom - this.options.now();
    if (wait <= 0) {
      void this.ask("extend");
      return;
    }
    this.cancelTrailing = this.options.schedule(() => {
      this.cancelTrailing = null;
      this.sendActivity();
    }, wait);
  }

  private comeBack(): void {
    if (!this.options.activity.isVisible) return;
    this.hasAskedAtEnd = false;
    if (this.left === 0) return this.assess();
    if (this.isAsking) return;
    const age = this.options.now() - this.confirmedAt;
    if (age >= RETURN_AFTER_MS || (this.isWarning && age >= ANSWER_FRESH_MS)) {
      void this.ask("loadTime");
      return;
    }
    this.assess();
  }

  /** Reads the count. It may be stale, so a warning it calls for is first put to the server. */
  private assess(): void {
    const { left } = this;
    if (left > this.options.warnMs) return this.settle();
    if (left === 0) return this.reachEnd();
    if (this.isWarning) {
      if (this.isLastMinuteCheckDue(left)) {
        this.hasAskedLastMinute = true;
        void this.ask("loadTime");
      }
      this.publish();
      this.arrange();
      return;
    }
    // A hidden page asks nothing: coming back to it does.
    if (this.isDismissed || this.isAsking || !this.options.activity.isVisible) return this.arrange();
    void this.ask(this.hasRecentActivity && this.canExtend ? "extend" : "loadTime");
  }

  private isLastMinuteCheckDue(left: number): boolean {
    const isOld = this.options.now() - this.confirmedAt >= ANSWER_FRESH_MS;
    return !this.hasAskedLastMinute && this.canExtend && left <= LAST_MINUTE_MS && isOld && this.isFree();
  }

  private isFree(): boolean {
    return !this.isAsking && this.options.activity.isVisible;
  }

  /** The count is over, and only the server can say the session is. */
  private reachEnd(): void {
    this.isWarning = !this.isDismissed;
    this.publish();
    this.arrange();
    if (this.hasAskedAtEnd || !this.isFree()) return;
    this.hasAskedAtEnd = true;
    void this.ask("loadTime");
  }

  private async ask(question: keyof SessionClock): Promise<void> {
    const order = ++this.asked;
    if (question === "extend") {
      this.extendsFrom = this.options.now() + this.options.extendEveryMs;
      this.activeAt = null;
      this.cancelTrailing?.();
      this.cancelTrailing = null;
    }
    this.isAsking = true;
    this.failedAt = null;
    const time = await this.timeFrom(question);
    if (this.stopped.signal.aborted || order !== this.asked) return;
    this.isAsking = false;
    this.isExtending = false;
    if (time === undefined) this.holdOff();
    if (time === null) this.giveUp();
    if (time) this.take(time);
    this.settle(question);
  }

  /** @returns `null` when there is no session, or no longer this one; `undefined` when it cannot be known. */
  private async timeFrom(question: keyof SessionClock): Promise<SessionTime | null | undefined> {
    if (!this.options.isCurrent()) return null;
    const time = await this.withinLimit((signal) => this.options.clock[question](signal)).catch(() => undefined);
    // A refusal too may be because the credential changed meanwhile.
    return this.options.isCurrent() ? time : null;
  }

  /** The count is over whatever the session finds out: if it cannot, what is shown must not go on as if nothing. */
  private giveUp(): void {
    this.endsAt = this.failedAt = this.options.now();
    this.hasAskedAtEnd = true;
    this.options.reportEnd();
  }

  /** An unanswered question does not count as an extension, but activity must not press a server in trouble. */
  private holdOff(): void {
    this.failedAt = this.options.now();
    this.extendsFrom = Math.min(this.extendsFrom, this.failedAt + RETRY_AFTER_MS);
  }

  private async withinLimit<T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const timeUp = new AbortController();
    const cancel = this.options.schedule(() => timeUp.abort(), CALL_LIMIT_MS);
    const link = new LinkedAbort([this.stopped.signal, timeUp.signal]);
    try {
      return await new AbortRace(link.signal).against(call(link.signal));
    } finally {
      link.release();
      cancel();
    }
  }

  private take({ idleSeconds, maxSeconds }: SessionTime): void {
    const seconds = Math.min(idleSeconds, maxSeconds);
    if (!Number.isFinite(seconds)) return;
    this.confirmedAt = this.options.now();
    this.endsAt = this.confirmedAt + Math.max(0, seconds) * 1000;
    this.canExtend = maxSeconds > idleSeconds;
    if (this.canExtend) this.isDismissed = false;
    if (this.left > 0) this.hasAskedAtEnd = false;
    if (this.left > this.options.warnMs) this.hasAskedLastMinute = false;
  }

  /** Shows what the latest answer, or the lack of one, leaves. */
  private settle(answered?: keyof SessionClock): void {
    const { left } = this;
    if (left === 0) return this.reachEnd();
    if (left > this.options.warnMs) this.isWarning = false;
    else if (!this.isWarning && this.hasRecentActivity && this.canExtend && answered !== "extend") {
      // They did something before any warning showed: extend rather than warn somebody who is there. Not right
      // after extending: with a session shorter than the warning, or a server that hangs, it would never stop.
      void this.ask("extend");
      return;
    } else this.isWarning = !this.isDismissed;
    this.publish();
    this.arrange();
  }

  /** The one timer of the count: the warning falling due, or the next second of a warning. */
  private arrange(): void {
    this.cancelNext?.();
    this.cancelNext = null;
    // A listener may have ended the session on being told.
    if (this.stopped.signal.aborted) return;
    const delay = this.delayToNext();
    if (delay !== null) this.cancelNext = this.options.schedule(() => this.assess(), delay);
  }

  private delayToNext(): number | null {
    const { left } = this;
    if (left === Infinity || left === 0) return null;
    // To the next whole second, so that the number shown steps evenly.
    if (this.isWarning) return left % 1000 || 1000;
    if (this.isDismissed) return left;
    return left > this.options.warnMs ? left - this.options.warnMs : null;
  }

  private publish(): void {
    this.options.show({
      isWarning: this.isWarning,
      secondsLeft: this.isWarning ? Math.ceil(this.left / 1000) : 0,
      canExtend: this.canExtend,
      isExtending: this.isExtending,
    });
  }
}
