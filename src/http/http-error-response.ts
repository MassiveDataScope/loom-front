import { ApiError, AuthChallenge } from "../core/index.js";
import { RetryAfterHeader } from "../core/retry-after.js";

/** Enough for any loom error body; a longer one is not read, so a hostile server cannot exhaust memory. */
const MAX_ERROR_BODY_BYTES = 64 * 1024;
/** One day: a longer wait would overflow a browser timer and fire at once. */
const MAX_RETRY_AFTER_SECONDS = 86_400;

/** A non-2xx response, read within bounds into the `ApiError` its loom body describes. */
export class HttpErrorResponse {
  /** @param now - Epoch milliseconds, to turn an HTTP-date `Retry-After` into seconds. */
  constructor(
    private readonly response: Response,
    private readonly now: number = Date.now(),
  ) {}

  /** Never throws: an unreadable, oversized or non-JSON body still gives an `ApiError` for the status. */
  async toApiError(): Promise<ApiError> {
    const { status, headers } = this.response;
    const body = await this.readJson();
    const challenge =
      status === 401 ? AuthChallenge.fromUnauthorized(headers.get("www-authenticate"), body) : undefined;
    return ApiError.fromLoomBody(status, body, this.retryAfterSeconds(), challenge);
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
    const seconds = new RetryAfterHeader(this.response.headers.get("retry-after")).secondsAfter(() => this.now);
    return seconds === undefined ? undefined : Math.min(Math.round(seconds), MAX_RETRY_AFTER_SECONDS);
  }
}
