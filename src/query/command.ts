import type { QueryKey } from "@tanstack/react-query";
import { ApiError } from "../core/index.js";
import { Listeners } from "../core/listeners.js";
import type { QueryStore } from "./query-store.js";

/** How a command goes. */
export type CommandState<Output> =
  | { readonly status: "idle" }
  | { readonly status: "sending" }
  | { readonly status: "done"; readonly value: Output }
  | { readonly status: "failed"; readonly error: ApiError };

export interface CommandOptions<Input, Output> {
  readonly send: (input: Input) => Promise<Output>;
  /** The keys to refresh, by their start, once the command may have been applied. */
  readonly refreshes?: readonly QueryKey[];
}

const IDLE = { status: "idle" } as const;

/**
 * A change asked of the server: sent once at a time, never retried. What it says belongs to the session that sent
 * it, so nothing of it is seen once that session is over.
 */
export class Command<Input, Output> {
  private readonly listeners = new Listeners();
  private current: CommandState<Output> = IDLE;
  /** The store's generation when the latest command was sent. */
  private sentIn: number | undefined;

  constructor(readonly store: QueryStore) {
    this.subscribe = this.subscribe.bind(this);
    this.getState = this.getState.bind(this);
    this.reset = this.reset.bind(this);
  }

  subscribe(listener: () => void): () => void {
    const stops = [this.listeners.add(listener), this.store.subscribe(listener)];
    return () => stops.forEach((stop) => stop());
  }

  getState(): CommandState<Output> {
    return this.sentIn === this.store.generation ? this.current : IDLE;
  }

  /** Does nothing while one is being sent, or while the store is closed. */
  async send(input: Input, { send, refreshes = [] }: CommandOptions<Input, Output>): Promise<void> {
    if (this.getState().status === "sending" || this.store.isClosed) return;
    const sentIn = this.store.generation;
    this.sentIn = sentIn;
    this.show({ status: "sending" });
    const outcome = await this.outcomeOf(input, send);
    if (sentIn !== this.store.generation) return;
    const mayBeApplied = outcome.status === "done" || outcome.error.code === "unconfirmed";
    // Given no prefix, `refresh` would read everything again.
    if (mayBeApplied && refreshes.length > 0) this.store.refresh(...refreshes);
    this.show(outcome);
  }

  /** Forgets how the last one went; one being sent stays. */
  reset(): void {
    if (this.getState().status !== "sending") this.show(IDLE);
  }

  private async outcomeOf(input: Input, send: CommandOptions<Input, Output>["send"]) {
    try {
      return { status: "done", value: await send(input) } as const;
    } catch (error) {
      return { status: "failed", error: ApiError.from(error, "request_failed") } as const;
    }
  }

  private show(state: CommandState<Output>): void {
    this.current = state;
    this.listeners.tell();
  }
}
