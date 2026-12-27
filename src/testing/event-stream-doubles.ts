import type { OpenEventStream } from "../live/index.js";

export interface MemoryEventStreamOptions {
  /** Whether it replays what a client missed when asked with `Last-Event-ID`: true unless given. */
  readonly canResume?: boolean;
}

/** An event for the server to send. */
export interface MemoryStreamEvent {
  /** The `event:` name, which may not contain CR or LF. */
  readonly type?: string;
  readonly data: string;
  /** The `id:` a client resumes after, which may not contain CR, LF or NUL. */
  readonly id?: string;
}

/** One request that reached the server. */
export interface MemoryStreamRequest {
  readonly lastEventId: string | null;
  readonly headers: Headers;
}

interface KeptEvent {
  readonly id: string | undefined;
  readonly frame: Uint8Array;
}

const LINE_ENDING = /\r\n|\r|\n/;
const BREAKS_A_FIELD = /[\r\n]/;
const BREAKS_AN_ID = /[\r\n\0]/;

/** The body of one answer, which the server feeds until it ends, breaks, is aborted or is cancelled. */
class StreamConnection {
  readonly body: ReadableStream<Uint8Array>;
  private controller!: ReadableStreamDefaultController<Uint8Array>;
  private isOver = false;
  private readonly onAbort = () => this.fail(this.signal.reason);

  constructor(private readonly signal: AbortSignal) {
    this.body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.controller = controller;
      },
      cancel: () => void this.release(),
    });
    signal.addEventListener("abort", this.onAbort, { once: true });
  }

  send(frame: Uint8Array): void {
    // A copy: a reader may transfer or change the bytes, and the history keeps them.
    if (!this.isOver) this.controller.enqueue(frame.slice());
  }

  end(): void {
    if (this.release()) this.controller.close();
  }

  fail(reason: unknown): void {
    if (this.release()) this.controller.error(reason);
  }

  /** @returns Whether it was still open: a stream closed or cancelled refuses to be closed again. */
  private release(): boolean {
    if (this.isOver) return false;
    this.isOver = true;
    this.signal.removeEventListener("abort", this.onAbort);
    return true;
  }
}

/**
 * An event stream server in memory: the double of `OpenEventStream`, for a test of any runner or a demo in the
 * browser. Hand `open` to an `EventChannel` and drive the server with the other methods. It serves one client at a
 * time, keeps every event it is given and replays those a client missed.
 */
export class MemoryEventStream {
  private readonly canResume: boolean;
  private readonly encoder = new TextEncoder();
  private readonly history: KeptEvent[] = [];
  private readonly received: MemoryStreamRequest[] = [];
  private connection: StreamConnection | null = null;
  private isOffline = false;
  private refusal: ResponseInit | null = null;

  constructor({ canResume = true }: MemoryEventStreamOptions = {}) {
    this.canResume = canResume;
    this.open = this.open.bind(this);
  }

  /** The requests that reached the server, refused ones included, in order. */
  get requests(): readonly MemoryStreamRequest[] {
    return this.received;
  }

  /**
   * Answers as `fetch` would: a `text/event-stream` response whose body stays open, after ending the previous one.
   * Bound, so it can be handed over as it is. Rejects with the signal's reason when it has already aborted, and
   * with a `TypeError` while offline.
   */
  async open({ headers, signal }: Parameters<OpenEventStream>[0]): Promise<Response> {
    if (signal.aborted) throw signal.reason;
    if (this.isOffline) throw new TypeError("Failed to fetch");
    const sent = new Headers(headers);
    const lastEventId = sent.get("last-event-id");
    this.received.push({ lastEventId, headers: sent });
    if (this.refusal) return new Response(null, this.refusal);
    this.connection?.end();
    const connection = new StreamConnection(signal);
    this.connection = connection;
    for (const { frame } of this.missedAfter(lastEventId)) connection.send(frame);
    return new Response(connection.body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
  }

  /**
   * Keeps the event and sends it to the client, if one is connected.
   *
   * @throws RangeError when `id` or `type` holds a character that would break the framing.
   */
  emit({ type, data, id }: MemoryStreamEvent): void {
    if (id !== undefined && BREAKS_AN_ID.test(id)) throw new RangeError("An event id may not hold CR, LF or NUL");
    if (type !== undefined && BREAKS_A_FIELD.test(type)) throw new RangeError("An event name may not hold CR or LF");
    const lines = [
      ...(id === undefined ? [] : [`id: ${id}`]),
      ...(type === undefined ? [] : [`event: ${type}`]),
      ...data.split(LINE_ENDING).map((line) => `data: ${line}`),
    ];
    const frame = this.encoder.encode(`${lines.join("\n")}\n\n`);
    this.history.push({ id, frame });
    this.connection?.send(frame);
  }

  /** Breaks the current connection: its body fails as a network error does. */
  disconnect(): void {
    this.connection?.fail(new TypeError("network error"));
    this.connection = null;
  }

  /** Breaks the current connection and makes `open` reject until `goOnline`. */
  goOffline(): void {
    this.isOffline = true;
    this.disconnect();
  }

  goOnline(): void {
    this.isOffline = false;
  }

  /** Makes every next request answer this status, with no stream, until `accept`. */
  refuse(status: number, headers?: Readonly<Record<string, string>>): void {
    this.refusal = { status, headers: { ...headers } };
  }

  /** Serves the stream again after `refuse`. */
  accept(): void {
    this.refusal = null;
  }

  /** What a client that last saw `lastEventId` has not seen: all that is kept when the id is unknown. */
  private missedAfter(lastEventId: string | null): readonly KeptEvent[] {
    if (!this.canResume || lastEventId === null) return [];
    return this.history.slice(this.history.map((event) => event.id).lastIndexOf(lastEventId) + 1);
  }
}
