/** Calls back once after a delay. Returns the function that cancels the call. */
export type Schedule = (callback: () => void, delayMs: number) => () => void;

/** The platform's own timer, for whoever is not given another. */
export class Timer {
  static readonly schedule: Schedule = (callback, delayMs) => {
    const timer = setTimeout(callback, delayMs);
    return () => clearTimeout(timer);
  };
}
