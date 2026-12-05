import { vi } from "vitest";
import type { CsrfTokenSource, TokenSource } from "../../../src/core";
import { LoomClient, type LoomClientOptions } from "../../../src/http";
import type { Paths } from "./paths";

/** The doubles every LoomClient test shares: a change of options or ports touches only this file. */
export const TOKEN = "secret-bearer-token";
export const CSRF = "secret-csrf-token";
export const BASE_URL = "http://api.test/api/v1";

export const tokenSource: TokenSource = { loadToken: async () => TOKEN };
export const csrfSource: CsrfTokenSource = { loadCsrfToken: () => CSRF };

/** A client on `BASE_URL` whose fetch answers with `answer` and records every request it was given. */
export function clientWith(options: Partial<LoomClientOptions> = {}, answer: () => Response | Promise<Response> = () => Response.json({})) {
  const fetchMock = vi.fn<(input: Request) => Promise<Response>>(async () => answer());
  const client = new LoomClient<Paths>({ baseUrl: BASE_URL, fetch: fetchMock, ...options });
  return { client, sent: () => fetchMock.mock.calls.map(([request]) => request) };
}
