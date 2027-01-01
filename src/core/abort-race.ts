/**
 * Stops waiting for work once a signal aborts, whether or not the work itself heeds the signal.
 *
 * @returns What `work` gives, or a rejection with the signal's reason if it aborts first.
 */
export function raceAbort<T>(signal: AbortSignal, work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const giveUp = () => reject(signal.reason);
    if (signal.aborted) {
      void work.catch(() => undefined);
      giveUp();
      return;
    }
    signal.addEventListener("abort", giveUp, { once: true });
    void work.then(resolve, reject).finally(() => signal.removeEventListener("abort", giveUp));
  });
}
