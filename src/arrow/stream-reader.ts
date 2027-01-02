import { RecordBatchReader, type RecordBatch, type Schema } from "apache-arrow";
import { ApiError } from "../core/index.js";

const DEFAULT_MAX_RECEIVED_BYTES = 64 * 1024 * 1024;

export interface ArrowStreamReaderOptions {
  /** The most bytes one answer may send: 64 MiB unless given. */
  readonly maxReceivedBytes?: number;
  readonly signal?: AbortSignal;
}

/** The stream passed `maxReceivedBytes`; an `ApiError` with code `client_limit_exceeded`. */
export class ArrowStreamLimitError extends ApiError {
  constructor(readonly maxReceivedBytes: number) {
    super({
      status: 0,
      code: "client_limit_exceeded",
      message: `Arrow stream exceeded the ${maxReceivedBytes} byte limit`,
      isRetryable: false,
    });
    this.name = "ArrowStreamLimitError";
  }
}

/** The stream ended without its end-of-stream marker; an `ApiError` with code `stream_incomplete`. */
export class ArrowStreamTruncatedError extends ApiError {
  constructor() {
    super({
      status: 0,
      code: "stream_incomplete",
      message: "Arrow IPC stream ended without an end-of-stream marker",
      isRetryable: false,
    });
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

  private static async *batchesOf(
    reader: RecordBatchReader,
    signal: AbortSignal | undefined,
  ): AsyncGenerator<RecordBatch> {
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
    let tail: Uint8Array = new Uint8Array(0);
    const cancelOnAbort = () => {
      void reader.cancel().catch(() => undefined);
    };
    signal?.addEventListener("abort", cancelOnAbort, { once: true });
    try {
      while (true) {
        if (signal?.aborted) throw ArrowStreamReader.abortError();
        const { done, value } = await reader.read();
        if (done) {
          if (signal?.aborted) throw ArrowStreamReader.abortError();
          finished = true;
          ArrowStreamReader.requireEndMarker(tail);
          return;
        }
        if (!value) continue;

        receivedBytes += value.byteLength;
        if (receivedBytes > maxReceivedBytes) {
          await reader.cancel("Arrow stream byte limit exceeded");
          throw new ArrowStreamLimitError(maxReceivedBytes);
        }
        tail = ArrowStreamReader.lastBytes(tail, value);
        yield value;
      }
    } finally {
      signal?.removeEventListener("abort", cancelOnAbort);
      // Stopping early (consumer break, decode error, limit) must not leave the download running.
      if (!finished) await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }

  /** @throws ArrowStreamTruncatedError when the stream ended without its end-of-stream marker. */
  private static requireEndMarker(tail: Uint8Array): void {
    if (!ArrowStreamReader.hasEndMarker(tail)) throw new ArrowStreamTruncatedError();
  }

  /** The last `END_MARKER_LENGTH` bytes of `tail` followed by `chunk`, copying only those bytes. */
  private static lastBytes(tail: Uint8Array, chunk: Uint8Array): Uint8Array {
    if (chunk.byteLength >= END_MARKER_LENGTH) return chunk.slice(-END_MARKER_LENGTH);
    const joined = new Uint8Array(tail.byteLength + chunk.byteLength);
    joined.set(tail);
    joined.set(chunk, tail.byteLength);
    return joined.slice(-END_MARKER_LENGTH);
  }

  private static hasEndMarker(tail: Uint8Array): boolean {
    return tail.length === END_MARKER_LENGTH && tail.every((byte, index) => byte === (index < 4 ? 0xff : 0));
  }

  private static abortError(): DOMException {
    return new DOMException("The operation was aborted", "AbortError");
  }
}
