import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

/** Imported as the playground's server gives them: the page and the client share one copy of each module. */
const SOURCE = `/@fs${join(import.meta.dirname, "../../src")}`;
const WAYS = ["json", "text", "arrayBuffer", "blob", "reader", "copy"] as const;

let stalling: Server;
let origin: string;

test.beforeAll(async () => {
  // Sends part of a body and never ends it.
  stalling = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    response.write(`{"tables":${" ".repeat(2048)}`);
  });
  await new Promise<void>((listening) => stalling.listen(0, "127.0.0.1", listening));
  origin = `http://127.0.0.1:${(stalling.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
  stalling.closeAllConnections();
  await new Promise((closed) => stalling.close(closed));
});

// Engines disagree on what a cut read fails with, so each one is asked.
for (const way of WAYS) {
  test(`a ${way} read cut by the end of the session says so`, async ({ page }) => {
    await page.goto("/");
    const failure = await page.evaluate(
      async ({ source, origin, way }) => {
        const { LoomClient } = await import(/* @vite-ignore */ `${source}/http/index.ts`);
        const { ApiError } = await import(/* @vite-ignore */ `${source}/core/index.ts`);
        const ending = new AbortController();
        const session = { signal: ending.signal, epoch: 1, renew: async () => true, reportRenewedRefusal() {} };
        const { api } = new LoomClient({ baseUrl: origin, session });
        const { response } = await api.GET("/tables", { parseAs: "stream" });
        const drain = async () => {
          const chunks = response.body.getReader();
          while (!(await chunks.read()).done);
        };
        const reading: Promise<unknown> =
          way === "reader" ? drain() : way === "copy" ? response.clone().text() : response[way]();
        const outcome = reading.then(
          () => "read",
          (error: { code?: string; name: string }) => error.code ?? error.name,
        );
        setTimeout(() => ending.abort(ApiError.fromSessionEnd()), 50);
        return Promise.race([outcome, new Promise((late) => setTimeout(() => late("hanging"), 3000))]);
      },
      { source: SOURCE, origin, way },
    );
    expect(failure).toBe("session_ended");
  });
}
