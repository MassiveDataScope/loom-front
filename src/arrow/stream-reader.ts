import { RecordBatchReader, type RecordBatch, type Schema } from "apache-arrow";

export const DEFAULT_MAX_RECEIVED_BYTES = 64 * 1024 * 1024;

export interface ArrowStreamReaderOptions {
  readonly maxReceivedBytes?: number;
  readonly signal?: AbortSignal;
}

export class ArrowStreamLimitError extends Error {
  constructor(readonly maxReceivedBytes: number) {
    super(`Arrow stream exceeded the ${maxReceivedBytes} byte limit`);
    this.name = "ArrowStreamLimitError";
  }
}

export class ArrowStreamTruncatedError extends Error {
  constructor() {
    super("Arrow IPC stream ended without an end-of-stream marker");
    this.name = "ArrowStreamTruncatedError";
  }
}

/** The 8-byte end-of-stream marker of the IPC stream format: continuation 0xFFFFFFFF, then a zero length. */
const END_MARKER_LENGTH = 8;

/**
 * Reads an Arrow IPC stream from an HTTP response. HTTP chunks are only transport fragments; `batches`
 * yields complete record batches, skipping empty ones. The download stops as soon as reading stops: on
 * abort, on the byte limit, on a decoding error, or when the consumer breaks out.
 */
export class ArrowStreamReader {
  private constructor(
    /** Known once `open` resolves, so headers can render before (or without) any data. */
    readonly schema: Schema,
    readonly batches: AsyncGenerator<RecordBatch>,
  ) {}

  /**
   * Opens the stream and resolves once its schema is known.
   *
   * @throws RangeError when `maxReceivedBytes` is not a non-negative safe integer.
   * @throws `AbortError` when the signal is already aborted.
   */
  static async open(response: Response, options: ArrowStreamReaderOptions = {}): Promise<ArrowStreamReader> {
    const maxReceivedBytes = options.maxReceivedBytes ?? DEFAULT_MAX_RECEIVED_BYTES;
    if (!Number.isSafeInteger(maxReceivedBytes) || maxReceivedBytes < 0) {
      throw new RangeError("maxReceivedBytes must be a non-negative safe integer");
    }
    const signal = options.signal;
    if (signal?.aborted) throw ArrowStreamReader.abortError();

    const reader = await RecordBatchReader.from(ArrowStreamReader.chunksOf(response, maxReceivedBytes, signal));
    try {
      await reader.open();
    } catch (error) {
      await reader.cancel();
      throw error;
    }
    return new ArrowStreamReader(reader.schema, ArrowStreamReader.batchesOf(reader, signal));
  }

  private static async *batchesOf(reader: RecordBatchReader, signal: AbortSignal | undefined): AsyncGenerator<RecordBatch> {
    try {
      for await (const batch of reader) {
        if (signal?.aborted) throw ArrowStreamReader.abortError();
        if (batch.numRows === 0) continue;
        yield batch;
      }
    } finally {
      await reader.cancel();
    }
  }

  private static async *chunksOf(
    response: Response,
    maxReceivedBytes: number,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<Uint8Array> {
    if (!response.body) throw new Error("Arrow response has no body");

    const reader = response.body.getReader();
    let receivedBytes = 0;
    let finished = false;
    let tail = new Uint8Array(0);
    const cancelOnAbort = () => {
      void reader.cancel();
    };
    signal?.addEventListener("abort", cancelOnAbort, { once: true });
    try {
      while (true) {
        if (signal?.aborted) throw ArrowStreamReader.abortError();
        const { done, value } = await reader.read();
        if (done) {
          if (signal?.aborted) throw ArrowStreamReader.abortError();
          finished = true;
          if (!ArrowStreamReader.hasEndMarker(tail)) throw new ArrowStreamTruncatedError();
          return;
        }
        if (!value) continue;

        receivedBytes += value.byteLength;
        if (receivedBytes > maxReceivedBytes) {
          await reader.cancel("Arrow stream byte limit exceeded");
          throw new ArrowStreamLimitError(maxReceivedBytes);
        }
        const combined = new Uint8Array(tail.byteLength + value.byteLength);
        combined.set(tail);
        combined.set(value, tail.byteLength);
        tail = combined.slice(-END_MARKER_LENGTH);
        yield value;
      }
    } finally {
      signal?.removeEventListener("abort", cancelOnAbort);
      // Stopping early (consumer break, decode error, limit) must not leave the download running.
      if (!finished) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  private static hasEndMarker(tail: Uint8Array): boolean {
    return (
      tail.length >= END_MARKER_LENGTH &&
      tail.slice(-END_MARKER_LENGTH).every((byte, index) => byte === (index < 4 ? 0xff : 0))
    );
  }

  private static abortError(): DOMException {
    return new DOMException("The operation was aborted", "AbortError");
  }
}
