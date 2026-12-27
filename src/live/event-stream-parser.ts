import type { ServerEvent } from "./server-event.js";

/**
 * What a chunk completed, in stream order: an event; the last event id set by a block without data; a `retry:`
 * value; or a block dropped for passing the size limit. `lastEventId` is the one in force after that block.
 */
export type StreamRecord =
  | { readonly kind: "event"; readonly event: ServerEvent; readonly lastEventId: string | null }
  | { readonly kind: "id"; readonly lastEventId: string | null }
  | { readonly kind: "retry"; readonly delayMs: number }
  | { readonly kind: "oversized" };

export interface EventStreamParserOptions {
  /** The most bytes one event block may take, not counting line endings or comments: a safe integer of 1 or more. */
  readonly maxEventBytes: number;
  /** The last event id an earlier connection left, which this stream starts with. */
  readonly lastEventId?: string | null;
}

const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const COLON = 0x3a;
const BYTE_ORDER_MARK = new Uint8Array([0xef, 0xbb, 0xbf]);
const DIGITS = /^\d+$/;

/**
 * Reads the WHATWG `text/event-stream` format from chunks cut anywhere. Lines are split on bytes and decoded
 * whole, so sizes are exact. A block that passes `maxEventBytes` is reported once and dropped up to its blank
 * line, without storing any more of it. An event left unfinished when the stream ends is never answered.
 */
export class EventStreamParser {
  private readonly maxEventBytes: number;
  private readonly decoder = new TextDecoder("utf-8", { ignoreBOM: true });
  private committedId: string | null;
  private isPastStart = false;
  private markBytesSeen = 0;
  private isAfterCarriageReturn = false;
  private isDropping = false;
  private isComment = false;
  /** The unfinished line, as it arrived: joining it on each chunk would be quadratic. */
  private pieces: Uint8Array[] = [];
  private lineBytes = 0;
  private blockBytes = 0;
  private eventType = "";
  private data: string[] = [];
  private blockId: string | undefined;

  /** @throws RangeError when `maxEventBytes` is not a safe integer of 1 or more. */
  constructor({ maxEventBytes, lastEventId = null }: EventStreamParserOptions) {
    this.maxEventBytes = EventStreamParser.checkedLimit(maxEventBytes);
    this.committedId = lastEventId;
  }

  /** @throws RangeError when `maxEventBytes` is not a safe integer of 1 or more. */
  static checkedLimit(maxEventBytes: number): number {
    if (!Number.isSafeInteger(maxEventBytes) || maxEventBytes < 1)
      throw new RangeError("maxEventBytes must be a safe integer of 1 or more");
    return maxEventBytes;
  }

  /** The id to resume from: the one of the last block that ended with its blank line. */
  get lastEventId(): string | null {
    return this.committedId;
  }

  /** Takes the next bytes of the stream and answers what they completed. */
  push(chunk: Uint8Array): readonly StreamRecord[] {
    const records: StreamRecord[] = [];
    const bytes = this.skipByteOrderMark(chunk, records);
    let start = 0;
    for (let index = 0; index < bytes.length; index += 1) {
      const byte = bytes[index];
      // The second half of a CRLF, which the CR has already ended: it may come in the next chunk.
      const isPairedLineFeed = byte === LINE_FEED && this.isAfterCarriageReturn;
      this.isAfterCarriageReturn = byte === CARRIAGE_RETURN;
      if (byte !== LINE_FEED && byte !== CARRIAGE_RETURN) continue;
      if (!isPairedLineFeed) {
        this.take(bytes.subarray(start, index), records);
        this.endLine(records);
      }
      start = index + 1;
    }
    this.take(bytes.subarray(start), records);
    return records;
  }

  /** The chunk without the stream's leading byte order mark, which may arrive in parts. */
  private skipByteOrderMark(chunk: Uint8Array, records: StreamRecord[]): Uint8Array {
    let index = 0;
    while (!this.isPastStart && index < chunk.length) {
      if (chunk[index] === BYTE_ORDER_MARK[this.markBytesSeen]) {
        index += 1;
        this.markBytesSeen += 1;
        this.isPastStart = this.markBytesSeen === BYTE_ORDER_MARK.length;
      } else {
        // Not a mark after all: what looked like its start belongs to the first line.
        this.isPastStart = true;
        this.take(BYTE_ORDER_MARK.subarray(0, this.markBytesSeen), records);
      }
    }
    return chunk.subarray(index);
  }

  private take(piece: Uint8Array, records: StreamRecord[]): void {
    if (piece.length === 0) return;
    if (this.lineBytes === 0) this.isComment = piece[0] === COLON;
    this.lineBytes += piece.length;
    // A comment is neither stored nor counted: keep-alives must not add up, however long.
    if (this.isDropping || this.isComment) return;
    if (this.blockBytes + this.lineBytes > this.maxEventBytes) {
      this.isDropping = true;
      this.pieces = [];
      this.resetBlock();
      records.push({ kind: "oversized" });
      return;
    }
    // A copy: the caller may reuse its chunk, and `slice` does not copy on every subclass of Uint8Array.
    this.pieces.push(new Uint8Array(piece));
  }

  private endLine(records: StreamRecord[]): void {
    const length = this.lineBytes;
    const pieces = this.pieces;
    this.lineBytes = 0;
    this.pieces = [];
    if (length === 0) return this.endBlock(records);
    if (this.isDropping || this.isComment) return;
    this.blockBytes += length;
    this.readField(this.decode(pieces, length), records);
  }

  private decode(pieces: readonly Uint8Array[], length: number): string {
    const line = new Uint8Array(length);
    let offset = 0;
    for (const piece of pieces) {
      line.set(piece, offset);
      offset += piece.length;
    }
    return this.decoder.decode(line);
  }

  private readField(line: string, records: StreamRecord[]): void {
    const colon = line.indexOf(":");
    const name = colon === -1 ? line : line.slice(0, colon);
    const rest = colon === -1 ? "" : line.slice(colon + 1);
    const value = rest.startsWith(" ") ? rest.slice(1) : rest;
    switch (name) {
      case "data":
        this.data.push(value);
        break;
      case "event":
        this.eventType = value;
        break;
      case "id":
        if (!value.includes("\0")) this.blockId = value;
        break;
      case "retry":
        if (DIGITS.test(value)) records.push({ kind: "retry", delayMs: Number(value) });
        break;
    }
  }

  private endBlock(records: StreamRecord[]): void {
    // The blank line that closes a dropped block: its state was cleared when it was dropped.
    if (this.isDropping) {
      this.isDropping = false;
      return;
    }
    const id = this.blockId;
    if (id !== undefined) this.committedId = id === "" ? null : id;
    if (this.data.length > 0) records.push({ kind: "event", event: this.event(), lastEventId: this.committedId });
    else if (id !== undefined) records.push({ kind: "id", lastEventId: this.committedId });
    this.resetBlock();
  }

  private event(): ServerEvent {
    const event = { type: this.eventType || "message", data: this.data.join("\n") };
    return this.blockId ? { ...event, id: this.blockId } : event;
  }

  private resetBlock(): void {
    this.blockBytes = 0;
    this.eventType = "";
    this.data = [];
    this.blockId = undefined;
  }
}
