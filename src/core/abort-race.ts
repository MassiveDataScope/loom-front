/** Stops waiting for work once a signal aborts, whether or not the work itself heeds the signal. */
export class AbortRace {
  constructor(private readonly signal: AbortSignal) {}

  /** @returns What `work` gives, or a rejection with the signal's reason if it aborts first. */
  against<T>(work: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      const giveUp = () => reject(this.signal.reason);
      if (this.signal.aborted) {
        void work.catch(() => undefined);
        giveUp();
        return;
      }
      this.signal.addEventListener("abort", giveUp, { once: true });
      void work.then(resolve, reject).finally(() => this.signal.removeEventListener("abort", giveUp));
    });
  }
}
