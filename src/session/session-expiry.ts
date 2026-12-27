import { Listeners } from "../core/listeners.js";
import { AwakeClock } from "./awake-clock.js";
import { ExpiryWatch, type ExpiryWatchOptions, type SessionExpirySnapshot } from "./expiry-watch.js";
import type { PersonActivity } from "./person-activity.js";
import type { SessionClock } from "./session-clock.js";
import type { Session } from "./session.js";

export interface SessionExpiryOptions {
  readonly session: Session;
  readonly clock: SessionClock;
  readonly activity: PersonActivity;
  /** How long before closing to warn: 5 minutes unless given. */
  readonly warnSeconds?: number;
  /** The least between two extensions asked for by activity: 5 minutes unless given. */
  readonly extendEverySeconds?: number;
  /** Milliseconds gone by, sleep included. */
  readonly now?: () => number;
  /** @returns The function that cancels the call. */
  readonly schedule?: (callback: () => void, delayMs: number) => () => void;
}

export const DEFAULT_WARN_SECONDS = 300;
export const DEFAULT_EXTEND_EVERY_SECONDS = 300;

const NOTHING_TO_SAY: SessionExpirySnapshot = /* @__PURE__ */ Object.freeze({
  isWarning: false,
  secondsLeft: 0,
  canExtend: false,
  isExtending: false,
});

/**
 * Keeps a session in use from closing, and warns before one that is not does. The server's `SessionClock` is the
 * only truth: this never ends a session itself, and asks it as little as it can, never on a period.
 *
 * It follows the session it is given: it works while one is open, drops everything when that one's `signal` aborts
 * and starts again with the next. `subscribe` and `getSnapshot` are bound, for `useSyncExternalStore`.
 */
export class SessionExpiry {
  private readonly session: Session;
  private readonly watching: Omit<ExpiryWatchOptions, "show" | "isCurrent" | "reportEnd">;
  private readonly listeners = new Listeners();
  private readonly leaveSession: () => void;
  private readonly disposed = new AbortController();
  private snapshot = NOTHING_TO_SAY;
  private watch: ExpiryWatch | null = null;
  private watched: AbortSignal | null = null;
  private epoch = 0;

  constructor({
    session,
    clock,
    activity,
    warnSeconds = DEFAULT_WARN_SECONDS,
    extendEverySeconds = DEFAULT_EXTEND_EVERY_SECONDS,
    now = new AwakeClock().now,
    schedule = (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
  }: SessionExpiryOptions) {
    this.session = session;
    this.watching = {
      clock,
      activity,
      warnMs: warnSeconds * 1000,
      extendEveryMs: extendEverySeconds * 1000,
      now,
      schedule,
    };
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
    this.leaveSession = session.subscribe(() => this.follow());
    this.follow();
  }

  /** @returns The function that stops the calls. */
  subscribe(listener: () => void): () => void {
    return this.listeners.add(listener);
  }

  /** The same object while nothing changes. */
  getSnapshot(): SessionExpirySnapshot {
    return this.snapshot;
  }

  /** The person says they are there: the answer to the warning. Asks nothing when it cannot be extended. */
  extend(): void {
    this.watch?.extend();
  }

  /** Closes the warning of a session that cannot be extended, until it ends. */
  dismiss(): void {
    this.watch?.dismiss();
  }

  /** Lets go of the session, the page and every timer, for good. */
  dispose(): void {
    this.leaveSession();
    this.disposed.abort();
    this.drop();
  }

  private follow(): void {
    if (this.disposed.signal.aborted) return;
    const { signal, epoch } = this.session;
    const isNewSession = signal !== this.watched && !signal.aborted && this.session.getSnapshot().account !== null;
    if (isNewSession) this.start(signal);
    else if (this.watch && epoch !== this.epoch) this.watch.confirm();
    this.epoch = epoch;
  }

  private start(signal: AbortSignal): void {
    this.drop();
    this.watched = signal;
    this.watch = new ExpiryWatch({
      ...this.watching,
      show: (snapshot) => this.show(snapshot),
      isCurrent: () => this.session.isCredentialCurrent(),
      // It rejects only when it cannot tell, and then the session stays as it is.
      reportEnd: () => void this.session.refreshAccount().catch(() => undefined),
    });
    signal.addEventListener("abort", () => this.drop(), { once: true, signal: this.disposed.signal });
  }

  private drop(): void {
    this.watch?.stop();
    this.watch = null;
    this.show(NOTHING_TO_SAY);
  }

  private show(next: SessionExpirySnapshot): void {
    const keys = Object.keys(next) as (keyof SessionExpirySnapshot)[];
    if (keys.every((key) => next[key] === this.snapshot[key])) return;
    this.snapshot = Object.freeze(next);
    this.listeners.tell();
  }
}
