import { ApiError } from "../core/index.js";

/** Enough for any loom error body; a longer one is not read, so a hostile server cannot exhaust memory. */
const MAX_ERROR_BODY_BYTES = 64 * 1024;
/** One day: a longer wait would overflow a browser timer and fire at once. */
const MAX_RETRY_AFTER_SECONDS = 86_400;
/** RFC 9110 §10.2.3: `delay-seconds`, or an HTTP-date in the IMF-fixdate form every sender must use. */
const DELAY_SECONDS = /^\d+$/;
const IMF_FIXDATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;

/** A non-2xx response, read within bounds into the `ApiError` its loom body describes. */
export class HttpErrorResponse {
  /** @param now - Epoch milliseconds, to turn an HTTP-date `Retry-After` into seconds. */
  constructor(
    private readonly response: Response,
    private readonly now: number = Date.now(),
  ) {}

  /** Never throws: an unreadable, oversized or non-JSON body still gives an `ApiError` for the status. */
  async toApiError(): Promise<ApiError> {
    return ApiError.fromLoomBody(this.response.status, await this.readJson(), this.retryAfterSeconds());
  }

  private async readJson(): Promise<unknown> {
    try {
      const text = await this.readCappedText();
      return text === undefined ? undefined : JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  /** The body as text, or `undefined` once it passes `MAX_ERROR_BODY_BYTES`; the rest is never downloaded. */
  private async readCappedText(): Promise<string | undefined> {
    if (!this.response.body) return "";
    const reader = this.response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = "";
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        received += chunk.value.byteLength;
        if (received > MAX_ERROR_BODY_BYTES) return undefined;
        text += decoder.decode(chunk.value, { stream: true });
      }
      return text + decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }

  private retryAfterSeconds(): number | undefined {
    const header = this.response.headers.get("retry-after");
    if (!header) return undefined;
    if (DELAY_SECONDS.test(header)) return Math.min(Number(header), MAX_RETRY_AFTER_SECONDS);
    const date = IMF_FIXDATE.test(header) ? Date.parse(header) : Number.NaN;
    if (Number.isNaN(date)) return undefined;
    return Math.min(Math.max(0, Math.round((date - this.now) / 1000)), MAX_RETRY_AFTER_SECONDS);
  }
}
