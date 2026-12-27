import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryEventStream } from "../../src/testing";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { channel, Readings } from "./readme-live-example";

const ROOT = join(import.meta.dirname, "..", "..");

beforeAll(stubJsdomLayout);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the README live example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block = /<!-- readme-live-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-live-example:end -->/.exec(
      readme,
    )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-live-example.tsx"), "utf8"));
  });

  it("shows the rows as they arrive, asks as LoomClient does and closes with the screen", async () => {
    const server = new MemoryEventStream();
    const fetchMock = vi.fn(({ headers, signal }: Request) =>
      server.open({ headers: Object.fromEntries(headers), signal, redirect: "error" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<Readings />);
    await vi.waitFor(() => expect(channel.getSnapshot().state).toBe("open"));

    const rows = [{ sensor: "north", value: 21.5, read_at: "2026-07-01T10:00:00Z" }];
    await act(async () => server.emit({ type: "readings", id: "1", data: JSON.stringify(rows) }));
    expect(await screen.findByText("21.5")).toBeTruthy();

    const request = fetchMock.mock.calls[0]?.[0];
    expect(new URL(request?.url ?? "").pathname).toBe("/api/v1/readings/events");
    expect(request?.redirect).toBe("error");
    expect(request?.headers.get("accept")).toBe("text/event-stream");

    unmount();
    expect(channel.getSnapshot().state).toBe("closed");
  });
});
