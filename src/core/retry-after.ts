/** RFC 9110 §10.2.3: `delay-seconds`, or an HTTP-date in the IMF-fixdate form every sender must use. */
const DELAY_SECONDS = /^\d+$/;
const IMF_FIXDATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/**
 * The wait a `Retry-After` header asks for, neither rounded nor capped: how much of it to honour is the caller's
 * business.
 *
 * @param value - The header as the server sent it.
 * @param now - Epoch milliseconds, read only to measure an HTTP date.
 * @returns Seconds, 0 for a date already past, or `undefined` when the value is neither form.
 */
export function retryAfterSeconds(value: string | null, now: () => number): number | undefined {
  const sent = value ?? "";
  if (DELAY_SECONDS.test(sent)) return Number(sent);
  if (!IMF_FIXDATE.test(sent)) return undefined;
  const seconds = (Date.parse(sent) - now()) / 1000;
  return Number.isNaN(seconds) ? undefined : Math.max(0, seconds);
}
