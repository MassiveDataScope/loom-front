import { vi } from "vitest";
import { ApiError, type SessionGuard } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import type { Paths } from "./paths";
import { MemoryCsrfTokenSource, MemoryTokenSource } from "../../../src/testing";

/** The doubles every LoomClient test shares: a change of options or ports touches only this file. */
export const TOKEN = "secret-bearer-token";
export const CSRF = "secret-csrf-token";
export const BASE_URL = "http://api.test/api/v1";

export const tokenSource = new MemoryTokenSource(TOKEN);
export const csrfSource = new MemoryCsrfTokenSource(CSRF);

/** A client on `BASE_URL` whose fetch answers with `answer` and records every request it was given. */
export class RecordingClient {
  readonly client: LoomClient<Paths>;
  private readonly fetchMock = vi.fn<(input: Request) => Promise<Response>>(async () => this.answer());

  constructor(
    options: Partial<LoomClientOptions> = {},
    private readonly answer: () => Response | Promise<Response> = () => Response.json({}),
  ) {
    this.client = new LoomClient<Paths>({ baseUrl: BASE_URL, fetch: this.fetchMock, ...options });
  }

  /** The requests sent so far, in order; an arrow so it survives destructuring. */
  readonly sent = (): Request[] => this.fetchMock.mock.calls.map(([request]) => request);
}

/** A guard the test drives by hand, which records what the client asks of it. */
export class FakeGuard implements SessionGuard {
  epoch = 1;
  readonly refused: number[] = [];
  readonly reported: number[] = [];
  private controller = new AbortController();
  answer: () => Promise<boolean> = async () => true;
  /** Whether the browser's credential is still the session's; renewing makes it so unless told otherwise. */
  isCurrent = true;
  isRepinned = true;
  /** What a refusal after renewing does: end, as a `Session` does. */
  onReport: () => void = () => this.end();

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  end(): void {
    this.controller.abort(ApiError.fromSessionEnd());
  }

  restart(): void {
    this.controller = new AbortController();
    this.epoch++;
  }

  async renew(refusedEpoch: number): Promise<boolean> {
    this.refused.push(refusedEpoch);
    const isAlive = await this.answer();
    if (isAlive && this.isRepinned) this.isCurrent = true;
    if (isAlive) this.epoch++;
    else this.end();
    return isAlive;
  }

  isCredentialCurrent(): boolean {
    return this.isCurrent;
  }

  reportRenewedRefusal(refusedEpoch: number): void {
    this.reported.push(refusedEpoch);
    this.onReport();
  }
}
