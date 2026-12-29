import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_QUERY_LABELS } from "../../src/query";
import { App, store } from "./readme-query-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  store.client.clear();
  vi.unstubAllGlobals();
});

describe("the README query example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-query-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-query-example:end -->/.exec(
        readme,
      )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-query-example.tsx"), "utf8"));
  });

  it("reads once and shows the answer", async () => {
    const server = vi.fn<(request: Request) => Promise<Response>>(async () => Response.json({ name: "Roadster" }));
    vi.stubGlobal("fetch", server);

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Roadster" })).toBeTruthy();
    expect(server).toHaveBeenCalledOnce();
    expect(new URL(server.mock.calls[0]?.[0].url ?? "").pathname).toBe("/api/v1/bikes/7");
  });

  it("says a 404 is not found", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json({ detail: { code: "not_found", message: "No" } }, { status: 404 }),
    );

    render(<App />);

    expect(await screen.findByText(DEFAULT_QUERY_LABELS.notFound)).toBeTruthy();
  });
});
