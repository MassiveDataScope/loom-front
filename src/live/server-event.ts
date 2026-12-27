/** One event as the server sent it. What its text means is the product's business. */
export interface ServerEvent {
  /** The event's name; `message` when the server gives none. */
  readonly type: string;
  readonly data: string;
  /** The id this very event carried; absent when it carried none, even if an earlier event did. */
  readonly id?: string;
}

/** Whoever hands over the events that arrive: an `EventChannel`, or a double of it. */
export interface ServerEventSource {
  /** Calls `listener` with each event, until the returned function is called. */
  onEvent(listener: (event: ServerEvent) => void): () => void;
}
