import type { Read } from "../../src/query";

export interface AskedRequest {
  readonly name: string;
  readonly signal: AbortSignal;
  readonly answer: (value: unknown) => void;
  readonly fail: (error: unknown) => void;
}

/** A server that answers when a test says so, and records what it was asked. It does not heed the signals itself. */
export class QueryServer {
  readonly asked: AskedRequest[] = [];

  ask<Value>(name: string, signal: AbortSignal): Promise<Value> {
    return new Promise((resolve, reject) => {
      this.asked.push({ name, signal, answer: (value) => resolve(value as Value), fail: reject });
    });
  }

  read(name: string, freshForMs?: number): Read<string> {
    return { key: name.split("/"), freshForMs, load: ({ signal }) => this.ask(name, signal) };
  }

  /** A read made of other reads, joined with a comma. */
  composed(name: string, parts: readonly Read<string>[]): Read<string> {
    return {
      key: name.split("/"),
      load: async ({ load }) => (await Promise.all(parts.map((part) => load(part)))).join(","),
    };
  }

  requestsFor(name: string): AskedRequest[] {
    return this.asked.filter((request) => request.name === name);
  }

  countOf(name: string): number {
    return this.requestsFor(name).length;
  }

  cancelledOf(name: string): number {
    return this.requestsFor(name).filter((request) => request.signal.aborted).length;
  }

  /** Answers the latest request for a name. */
  answer(name: string, value: unknown): void {
    this.latest(name).answer(value);
  }

  fail(name: string, error: unknown): void {
    this.latest(name).fail(error);
  }

  private latest(name: string): AskedRequest {
    const request = this.requestsFor(name).at(-1);
    if (!request) throw new Error(`Nothing was asked for ${name}`);
    return request;
  }
}
