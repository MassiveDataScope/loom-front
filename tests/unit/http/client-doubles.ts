import { vi } from "vitest";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import type { Paths } from "./paths";
import { MemoryCsrfTokenSource } from "../../../src/testing";
import { MemoryTokenSource } from "../../support/credential-doubles";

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
