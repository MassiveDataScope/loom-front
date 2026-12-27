/** RFC 9110 §10.2.3: `delay-seconds`, or an HTTP-date in the IMF-fixdate form every sender must use. */
const DELAY_SECONDS = /^\d+$/;
const IMF_FIXDATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/** The value of a `Retry-After` header, as the server sent it. */
export class RetryAfterHeader {
  constructor(private readonly value: string | null) {}

  /**
   * The wait the server asks for, neither rounded nor capped: how much of it to honour is the caller's business.
   *
   * @param now - Epoch milliseconds, read only to measure an HTTP date.
   * @returns Seconds, 0 for a date already past, or `undefined` when the value is neither form.
   */
  secondsAfter(now: () => number): number | undefined {
    const value = this.value ?? "";
    if (DELAY_SECONDS.test(value)) return Number(value);
    if (!IMF_FIXDATE.test(value)) return undefined;
    const seconds = (Date.parse(value) - now()) / 1000;
    return Number.isNaN(seconds) ? undefined : Math.max(0, seconds);
  }
}
