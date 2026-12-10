interface PendingCall {
  readonly callback: () => void;
  readonly delayMs: number;
  readonly dueAt: number;
}

/**
 * A clock and a timer that a test moves by hand: the `now` and `schedule` a `NoticeCenter` takes, so it can be
 * handed over whole (`new NoticeCenter(time)`). Nothing fires until the test says so.
 */
export class ManualTime {
  private currentMs = 0;
  private pendingCalls: PendingCall[] = [];

  readonly now = (): number => this.currentMs;

  readonly schedule = (callback: () => void, delayMs: number): (() => void) => {
    const call = { callback, delayMs, dueAt: this.currentMs + delayMs };
    this.pendingCalls.push(call);
    return () => {
      this.pendingCalls = this.pendingCalls.filter((pending) => pending !== call);
    };
  };

  /** The delay each call still pending was scheduled with, in the order they were scheduled. */
  get pendingDelays(): readonly number[] {
    return this.pendingCalls.map((call) => call.delayMs);
  }

  /** Moves the clock forward, firing on the way every call that falls due, each at its own time. */
  advance(elapsedMs: number): void {
    const target = this.currentMs + elapsedMs;
    for (let due = this.nextDueBy(target); due !== undefined; due = this.nextDueBy(target)) {
      this.currentMs = due.dueAt;
      this.fire(due);
    }
    this.currentMs = target;
  }

  /** Moves the clock forward and fires nothing, as a timer that is late does. */
  advanceWithoutFiring(elapsedMs: number): void {
    this.currentMs += elapsedMs;
  }

  /** Fires every pending call now, whether or not it is due, as a timer that wakes early does. */
  fireEarly(): void {
    for (const call of [...this.pendingCalls]) this.fire(call);
  }

  private nextDueBy(target: number): PendingCall | undefined {
    return this.pendingCalls
      .filter((call) => call.dueAt <= target)
      .sort((first, second) => first.dueAt - second.dueAt)[0];
  }

  private fire(call: PendingCall): void {
    this.pendingCalls = this.pendingCalls.filter((pending) => pending !== call);
    call.callback();
  }
}
