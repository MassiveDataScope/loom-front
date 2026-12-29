import { ApiError } from "../core/index.js";
import { RetryAfterHeader } from "../core/retry-after.js";

export const EVENT_STREAM_TYPE = "text/event-stream";
const NO_CONTENT = 204;

/**
 * What an answer that is no stream asks of whoever made the request: to close, to give up (`reject`), or to treat
 * it as a failed request, which may be worth trying again.
 */
export type StreamRefusal =
  { readonly kind: "close" } | { readonly kind: "reject" | "failure"; readonly error: ApiError };

/** What the server answered to the request of an event stream. */
export class StreamAnswer {
  constructor(private readonly response: Response) {}

  get isStream(): boolean {
    const { ok, status, headers } = this.response;
    const mediaType = headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    return ok && status !== NO_CONTENT && mediaType === EVENT_STREAM_TYPE;
  }

  get body(): ReadableStream<Uint8Array> | null {
    return this.response.body;
  }

  /**
   * Meant for an answer that is not a stream.
   *
   * @param now - Epoch milliseconds, read only to measure a `Retry-After` date.
   */
  refusal(now: () => number): StreamRefusal {
    const { ok, status, headers } = this.response;
    if (status === NO_CONTENT) return { kind: "close" };
    if (ok) {
      const message = "The server did not answer with an event stream";
      return { kind: "reject", error: ApiError.fromClientFailure("event_stream_rejected", message) };
    }
    const error = new ApiError({
      status,
      code: `http_${status}`,
      message: `Request failed with status ${status}`,
      retryAfterSeconds: new RetryAfterHeader(headers.get("retry-after")).secondsAfter(now),
    });
    return { kind: "failure", error };
  }

  /** Gives up the body, when it is not going to be read. */
  discard(): void {
    // Not awaited, and its failure is of no interest: the body may be locked or already broken.
    void this.response.body?.cancel().catch(() => undefined);
  }
}
