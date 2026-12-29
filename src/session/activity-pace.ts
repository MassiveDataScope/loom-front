import type { Schedule } from "../core/timer.js";

export interface ActivityPaceOptions {
  /** The least between two times the server is told. */
  readonly everyMs: number;
  readonly now: () => number;
  readonly schedule: Schedule;
  tellServer(): void;
}

/** A timer of a hidden page may fire this late; activity older than the interval and this is from before a sleep. */
const TIMER_SLACK_MS = 60_000;

/** When the person's activity is told to the server: at once, or when the interval since the last time ends. */
export class ActivityPace {
  private allowedFrom = -Infinity;
  /** Activity not yet told to the server. */
  private activeAt: number | null = null;
  private cancelTrailing: (() => void) | null = null;

  constructor(private readonly options: ActivityPaceOptions) {}

  /** Whether there is activity to tell, unless it is from before a sleep: that keeps no session open. */
  get hasRecentActivity(): boolean {
    const age = this.options.now() - (this.activeAt ?? -Infinity);
    return age <= this.options.everyMs + TIMER_SLACK_MS;
  }

  note(): void {
    this.activeAt = this.options.now();
  }

  /** Now if the interval allows, else once when it ends, so the last activity of an interval is not lost. */
  tell(): void {
    if (!this.hasRecentActivity || this.cancelTrailing) return;
    const wait = this.allowedFrom - this.options.now();
    if (wait <= 0) return this.options.tellServer();
    this.cancelTrailing = this.options.schedule(() => {
      this.cancelTrailing = null;
      this.tell();
    }, wait);
  }

  /** The server is being told: nothing is left to tell, and another interval begins. */
  startInterval(): void {
    this.allowedFrom = this.options.now() + this.options.everyMs;
    this.activeAt = null;
    this.stop();
  }

  /** The server may not have heard: it may be told again after `delayMs`, or sooner if the interval ends before. */
  retryAfter(delayMs: number): void {
    this.allowedFrom = Math.min(this.allowedFrom, this.options.now() + delayMs);
  }

  stop(): void {
    this.cancelTrailing?.();
    this.cancelTrailing = null;
  }
}
