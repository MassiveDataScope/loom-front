import { ApiError } from "../core/index.js";
import { KeptSnapshot } from "../core/kept-snapshot.js";
import { Listeners } from "../core/listeners.js";
import { RetryAfterHeader } from "../core/retry-after.js";
import { Timer } from "../core/timer.js";
import { EventStreamParser, type StreamRecord } from "./event-stream-parser.js";
import { ReconnectPolicy } from "./reconnect-policy.js";
import type { ServerEvent, ServerEventSource } from "./server-event.js";

/**
 * Opens the event stream: the product's own request, usually its `LoomClient` with `parseAs: "stream"`. The
 * channel gives it the headers to add, the signal that cancels it and the redirect policy.
 */
export type OpenEventStream = (init: {
  readonly headers: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
  readonly redirect: "error";
}) => Promise<Response>;

export const CHANNEL_STATES = ["idle", "connecting", "open", "retrying", "closed", "failed"] as const;
export type ChannelState = (typeof CHANNEL_STATES)[number];

interface ChannelProgress {
  readonly lastEventId: string | null;
  /** Events may have been missed: a connection opened again with no id to resume from. */
  readonly mayHaveGap: boolean;
}

/** How a channel comes to rest: `error` is why it failed. */
type ChannelEnd =
  { readonly state: "closed"; readonly error: null } | { readonly state: "failed"; readonly error: ApiError };

/**
 * What the channel is doing. Immutable: a change makes a new snapshot. `retryAt` is the clock time of the next
 * attempt while retrying, and `error` why it is retrying or failed; both are `null` otherwise.
 */
export type ChannelSnapshot = ChannelProgress &
  (
    | { readonly state: "idle"; readonly retryAt: null; readonly error: null }
    | { readonly state: "connecting"; readonly retryAt: null; readonly error: null }
    | { readonly state: "open"; readonly retryAt: null; readonly error: null }
    | { readonly state: "retrying"; readonly retryAt: number; readonly error: ApiError }
    | ({ readonly retryAt: null } & ChannelEnd)
  );

export interface EventChannelOptions {
  readonly open: OpenEventStream;
  /** The most bytes one event may take, a safe integer of 1 or more: 1 MiB unless given. */
  readonly maxEventBytes?: number;
  /**
   * The session the stream belongs to (`Session.signal`): once it aborts, the channel fails for good. Build one
   * channel per session, or a retry could go out under the next one, resuming where the previous one was.
   */
  readonly signal?: AbortSignal;
  /** Told of what the channel survives: an event too large and a listener that throws. */
  readonly onProblem?: (error: ApiError) => void;
  /** Epoch milliseconds: `Date.now` unless given. */
  readonly now?: () => number;
  /** Calls back after a delay and answers the function that cancels the call: `setTimeout` unless given. */
  readonly schedule?: (callback: () => void, delayMs: number) => () => void;
  /** A number in [0, 1) that spreads the retries: `Math.random` unless given. */
  readonly random?: () => number;
}

export const DEFAULT_MAX_EVENT_BYTES = 1024 * 1024;

const REMEMBERED_IDS = 1_000;
const EVENT_STREAM_TYPE = "text/event-stream";
const NO_CONTENT = 204;
/** Visible ASCII and spaces: what an id may hold to travel in `Last-Event-ID`. */
const HEADER_VALUE = /^[\x20-\x7e]+$/;

/**
 * Keeps a Server-Sent Events stream connected over `fetch`, so that the request carries the product's own
 * credentials in headers. `subscribe`, `getSnapshot` and `onEvent` are bound, so they can be handed to
 * `useSyncExternalStore` as they are.
 *
 * - A stream that breaks or ends, a network failure and a 408, 425, 429 or 5xx are retried, waiting longer each
 *   time until an event arrives, and never less than the server asks with `retry:` or `Retry-After`.
 * - A 204 closes the channel; any other refusal, or an answer that is not `text/event-stream`, fails it.
 * - Over a `LoomClient` with a session, a refused stream is renewed by the client; once the session ends the
 *   channel fails with `session_ended`.
 * - With a `signal`, once it aborts the channel fails with its reason if that is an `ApiError`, and with
 *   `session_ended` otherwise, whether it was idle, connecting, open or waiting to retry; `connect` cannot revive it.
 *   A channel already closed or failed is left as it was until then.
 * - Each attempt resumes with `Last-Event-ID`, the last id the server sent even if repeated, also after `close` or a
 *   failure followed by `connect`.
 * - An event whose id is among the last 1,000 seen is discarded.
 * - After `close` nothing of the old connection is delivered or changes the snapshot. Only the event being delivered
 *   when a listener closes still reaches the other listeners: it counts as seen and would not come again.
 */
export class EventChannel implements ServerEventSource {
  private readonly open: OpenEventStream;
  private readonly maxEventBytes: number;
  private readonly onProblem?: (error: ApiError) => void;
  private readonly signal?: AbortSignal;
  private readonly now: () => number;
  private readonly schedule: (callback: () => void, delayMs: number) => () => void;
  private readonly policy: ReconnectPolicy;
  private readonly stateListeners = new Listeners();
  private readonly eventListeners = new Set<(event: ServerEvent) => void>();
  private readonly seenIds = new Set<string>();
  private readonly kept = new KeptSnapshot<ChannelSnapshot>({
    state: "idle",
    lastEventId: null,
    mayHaveGap: false,
    retryAt: null,
    error: null,
  });
  /** The attempt that may still act. Whatever wakes up for another one does nothing. */
  private connection: AbortController | null = null;
  private cancelRetry: (() => void) | null = null;
  private serverRetryMs = 0;
  private hasOpened = false;

  /** @throws RangeError when `maxEventBytes` is not a safe integer of 1 or more. */
  constructor({
    open,
    maxEventBytes = DEFAULT_MAX_EVENT_BYTES,
    signal,
    onProblem,
    now = Date.now,
    schedule = Timer.schedule,
    random,
  }: EventChannelOptions) {
    this.open = open;
    // Each connection's parser checks it too: a bad limit is better refused here than at the first one.
    this.maxEventBytes = EventStreamParser.checkedLimit(maxEventBytes);
    this.onProblem = onProblem;
    this.signal = signal;
    this.now = now;
    this.schedule = schedule;
    this.policy = new ReconnectPolicy({ random });
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
    this.onEvent = this.onEvent.bind(this);
    this.stop = this.stop.bind(this);
    this.watchSignal();
  }

  /** Starts connecting from `idle`, `closed` or `failed`; otherwise it does nothing. */
  connect(): void {
    if (this.isActive || (this.signal?.aborted && this.current.state === "failed")) return;
    this.watchSignal();
    if (!this.signal?.aborted) this.attempt();
  }

  /** Cancels the request and any pending retry. Does nothing on a channel that is not connected or retrying. */
  close(): void {
    if (this.isActive) this.end({ state: "closed", error: null });
  }

  /**
   * @param listener - Called with each event, in order.
   * @returns The function that stops the calls.
   */
  onEvent(listener: (event: ServerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  /** Clears `mayHaveGap`, once the product has loaded again what it may have missed. */
  acknowledgeGap(): void {
    this.publish({ ...this.current, mayHaveGap: false });
  }

  /**
   * @param listener - Called after every change of the snapshot.
   * @returns The function that stops the calls.
   */
  subscribe(listener: () => void): () => void {
    return this.stateListeners.add(listener);
  }

  /** What the channel is doing now; the same object while nothing changes. */
  getSnapshot(): ChannelSnapshot {
    return this.current;
  }

  private get current(): ChannelSnapshot {
    return this.kept.value;
  }

  private get isActive(): boolean {
    const { state } = this.current;
    return state === "connecting" || state === "open" || state === "retrying";
  }

  /** Listened to while it can still change something: `end` lets go. */
  private watchSignal(): void {
    if (this.signal?.aborted) return this.stop();
    this.signal?.addEventListener("abort", this.stop, { once: true });
  }

  private stop(): void {
    const reason: unknown = this.signal?.reason;
    this.end({ state: "failed", error: reason instanceof ApiError ? reason : ApiError.fromSessionEnd() });
  }

  private attempt(): void {
    const connection = new AbortController();
    this.connection = connection;
    this.publish({ ...this.current, state: "connecting", retryAt: null, error: null });
    // A subscriber may have closed the channel on being told.
    if (this.connection === connection) void this.run(connection);
  }

  private async run(connection: AbortController): Promise<void> {
    const resumeId = this.resumableId();
    const headers: Record<string, string> = { Accept: EVENT_STREAM_TYPE };
    if (resumeId !== null) headers["Last-Event-ID"] = resumeId;
    let response: Response;
    try {
      response = await this.open({ headers, signal: connection.signal, redirect: "error" });
    } catch (error) {
      const failure = error instanceof ApiError ? error : ApiError.fromNetworkFailure(error);
      this.handleFailure(connection, failure);
      return;
    }
    if (this.connection !== connection) return this.discard(response);
    if (this.isStream(response)) return this.receive(connection, response, resumeId !== null);
    this.refuse(connection, response);
  }

  private resumableId(): string | null {
    const { lastEventId } = this.current;
    return lastEventId !== null && HEADER_VALUE.test(lastEventId) ? lastEventId : null;
  }

  private isStream(response: Response): boolean {
    const mediaType = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
    return response.ok && response.status !== NO_CONTENT && mediaType === EVENT_STREAM_TYPE;
  }

  /** An answer that is no stream: its body is not wanted, only what it says. */
  private refuse(connection: AbortController, response: Response): void {
    this.discard(response);
    const { status } = response;
    if (status === NO_CONTENT) return this.end({ state: "closed", error: null });
    if (response.ok) {
      const message = "The server did not answer with an event stream";
      return this.end({ state: "failed", error: ApiError.fromClientFailure("event_stream_rejected", message) });
    }
    const failure = new ApiError({
      status,
      code: `http_${status}`,
      message: `Request failed with status ${status}`,
      retryAfterSeconds: new RetryAfterHeader(response.headers.get("retry-after")).secondsAfter(() => this.now()),
    });
    this.handleFailure(connection, failure);
  }

  private discard(response: Response): void {
    // Not awaited, and its failure is of no interest: the body may be locked or already broken.
    void response.body?.cancel().catch(() => undefined);
  }

  private handleFailure(connection: AbortController, error: ApiError): void {
    if (this.connection !== connection) return;
    if (this.policy.mayRetry(error)) this.retry(connection, error);
    else this.end({ state: "failed", error });
  }

  private async receive(connection: AbortController, response: Response, isResuming: boolean): Promise<void> {
    const mayHaveGap = this.current.mayHaveGap || (this.hasOpened && !isResuming);
    this.hasOpened = true;
    this.publish({ ...this.current, state: "open", mayHaveGap, retryAt: null, error: null });
    if (this.connection !== connection) return this.discard(response);
    let failure: ApiError;
    try {
      if (response.body) await this.read(connection, response.body);
      failure = this.streamEnded();
    } catch (error) {
      // An `ApiError` says itself whether to try again: a session that ended does not come back by retrying.
      failure = error instanceof ApiError ? error : ApiError.fromNetworkFailure(error);
    }
    this.handleFailure(connection, failure);
  }

  private async read(connection: AbortController, body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    // Ends a read in flight even when the product's `open` did not hand the signal to `fetch`.
    connection.signal.addEventListener("abort", () => void reader.cancel().catch(() => undefined), { once: true });
    const parser = new EventStreamParser({
      maxEventBytes: this.maxEventBytes,
      lastEventId: this.current.lastEventId,
    });
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      this.applyAll(connection, parser.push(chunk.value));
    }
  }

  private streamEnded(): ApiError {
    return new ApiError({ status: 0, code: "network_error", message: "The event stream ended", isRetryable: true });
  }

  private applyAll(connection: AbortController, records: readonly StreamRecord[]): void {
    for (const record of records) {
      // A listener may have closed the channel: what is left of the chunk is not delivered.
      if (this.connection !== connection) return;
      this.apply(connection, record);
    }
  }

  private apply(connection: AbortController, record: StreamRecord): void {
    switch (record.kind) {
      case "event":
        this.receiveEvent(connection, record.event, record.lastEventId);
        break;
      case "id":
        this.publish({ ...this.current, lastEventId: record.lastEventId });
        break;
      case "retry":
        this.serverRetryMs = record.delayMs;
        break;
      case "oversized":
        this.reportOversized();
        break;
    }
  }

  private receiveEvent(connection: AbortController, event: ServerEvent, lastEventId: string | null): void {
    if (event.id !== undefined && !this.remember(event.id)) return this.publish({ ...this.current, lastEventId });
    this.policy.reset();
    // Stored before delivery and announced after: a subscriber that closes cannot lose an event already counted.
    const isNewId = this.kept.replace({ ...this.current, lastEventId });
    for (const listener of [...this.eventListeners]) this.guard(() => listener(event));
    if (isNewId && this.connection === connection) this.announce();
  }

  /** @returns Whether the id is new among those remembered. */
  private remember(id: string): boolean {
    if (this.seenIds.has(id)) return false;
    this.seenIds.add(id);
    const [oldest] = this.seenIds;
    if (this.seenIds.size > REMEMBERED_IDS && oldest !== undefined) this.seenIds.delete(oldest);
    return true;
  }

  private retry(connection: AbortController, error: ApiError): void {
    const requestedMs = Math.max(this.serverRetryMs, (error.retryAfterSeconds ?? 0) * 1000);
    const delayMs = this.policy.nextDelayMs(requestedMs);
    this.cancelRetry = this.schedule(() => {
      // Checked again: a scheduler may fail to cancel.
      if (this.connection === connection) this.attempt();
    }, delayMs);
    const retryAt = this.now() + delayMs;
    this.publish({ ...this.current, state: "retrying", retryAt, error });
  }

  private end(end: ChannelEnd): void {
    this.signal?.removeEventListener("abort", this.stop);
    this.cancelRetry?.();
    this.cancelRetry = null;
    const connection = this.connection;
    this.connection = null;
    connection?.abort();
    this.publish({ ...this.current, retryAt: null, ...end });
  }

  private publish(next: ChannelSnapshot): void {
    if (this.kept.replace(next)) this.announce();
  }

  private announce(): void {
    this.stateListeners.notify((listener) => this.guard(listener));
  }

  private guard(call: () => void): void {
    try {
      call();
    } catch (error) {
      // The error's own text may quote the event, so it travels only as the cause.
      this.report(ApiError.fromClientFailure("event_rejected", "A listener of the event channel threw", error));
    }
  }

  private reportOversized(): void {
    const message = `An event passed the ${this.maxEventBytes} byte limit and was dropped`;
    this.report(ApiError.fromClientFailure("event_too_large", message));
  }

  private report(error: ApiError): void {
    try {
      this.onProblem?.(error);
    } catch {
      // A failing reporter must not stop the channel, and there is nobody else to tell.
    }
  }
}
