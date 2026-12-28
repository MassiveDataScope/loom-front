import { AbortRace } from "../core/abort-race.js";
import { LinkedAbort } from "../core/linked-abort.js";
import type { Schedule } from "../core/timer.js";

/** A limit on how long a call is waited for, which holds even when the call ignores its signal. */
export class TimeLimit {
  /** @param reason - What a call that runs out of time is rejected with: an `AbortError` unless given. */
  constructor(
    private readonly limitMs: number,
    private readonly schedule: Schedule,
    private readonly reason?: () => unknown,
  ) {}

  /**
   * @param cancel - Ends the wait early, with its reason.
   * @throws The reason of whichever came first, `cancel` or the limit.
   */
  async run<T>(call: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T> {
    const timeUp = new AbortController();
    const unschedule = this.schedule(() => timeUp.abort(this.reason?.()), this.limitMs);
    const link = new LinkedAbort(cancel ? [cancel, timeUp.signal] : [timeUp.signal]);
    try {
      return await new AbortRace(link.signal).against(call(link.signal));
    } finally {
      link.release();
      unschedule();
    }
  }
}
