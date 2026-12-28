import type { LinkedAbort } from "../core/linked-abort.js";

/** What reads a whole body. An engine without one of them (`bytes`) keeps being without it. */
const WHOLE_READS = ["arrayBuffer", "blob", "bytes", "formData", "json", "text"] as const;

/**
 * A response whose body fails as soon as its link aborts, and releases the link when it has been read.
 *
 * It does not rely on the engine to cut a read in flight, nor to say why: some lose the request's signal once the
 * headers arrived, and some put an error of their own in place of the signal's reason.
 */
export class LinkedBody {
  private readonly reader: ReadableStreamDefaultReader<Uint8Array>;

  private constructor(
    body: ReadableStream<Uint8Array>,
    private readonly link: LinkedAbort,
  ) {
    this.reader = body.getReader();
  }

  /** @returns The same response, with the same address, over the linked body. */
  static of(response: Response, link: LinkedAbort): Response {
    if (!response.body || response.headers.get("content-length") === "0") {
      link.release();
      return response;
    }
    const { status, statusText, headers } = response;
    const linked = new Response(new LinkedBody(response.body, link).stream(), { status, statusText, headers });
    return LinkedBody.dress(linked, response, link.signal);
  }

  /** Gives `response`, and every copy of it, what the constructor and `clone` leave out of the original. */
  private static dress(response: Response, original: Response, signal: AbortSignal): Response {
    const { url, redirected, type } = original;
    const clone = () => LinkedBody.dress(Response.prototype.clone.call(response), original, signal);
    for (const [name, value] of Object.entries({ url, redirected, type, clone })) {
      Object.defineProperty(response, name, { value });
    }
    for (const name of WHOLE_READS) LinkedBody.keepReason(response, name, signal);
    return response;
  }

  /** Makes a read that the link cut fail with the link's reason, whatever the engine fails it with. */
  private static keepReason(response: Response, name: (typeof WHOLE_READS)[number], signal: AbortSignal): void {
    const read = response[name] as (() => Promise<unknown>) | undefined;
    if (!read) return;
    const value = async () => {
      try {
        return await read.call(response);
      } catch (error) {
        throw signal.aborted ? signal.reason : error;
      }
    };
    Object.defineProperty(response, name, { value });
  }

  private stream(): ReadableStream<Uint8Array> {
    const { signal } = this.link;
    return new ReadableStream<Uint8Array>(
      {
        start: (controller) => {
          const fail = () => {
            controller.error(signal.reason);
            void this.close(signal.reason);
          };
          if (signal.aborted) fail();
          else signal.addEventListener("abort", fail, { once: true });
        },
        pull: async (controller) => {
          try {
            const { done, value } = await this.reader.read();
            if (signal.aborted) return;
            if (!done) return controller.enqueue(value);
            this.link.release();
            controller.close();
          } catch (error) {
            this.link.release();
            if (!signal.aborted) controller.error(error);
          }
        },
        cancel: (reason) => this.close(reason),
      },
      // Nothing is read ahead of who reads it.
      { highWaterMark: 0 },
    );
  }

  private async close(reason: unknown): Promise<void> {
    this.link.release();
    await this.reader.cancel(reason).catch(() => undefined);
  }
}
