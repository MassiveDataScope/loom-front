import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { JsonRow } from "../../src/data";
import { stubJsdomLayout } from "../support/jsdom-layout";
import { loadOrders, Orders, orders } from "./readme-json-example";

const ROOT = join(import.meta.dirname, "..", "..");
const ROW = { order_id: "9007199254740993", amount: "10.50", created_at: "2026-07-01T10:00:00Z" };

beforeAll(stubJsdomLayout);
afterEach(() => {
  cleanup();
  orders.reset();
});

describe("the README JSON example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block = /<!-- readme-json-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-json-example:end -->/.exec(
      readme,
    )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-json-example.tsx"), "utf8"));
  });

  it("shows the rows with every digit", async () => {
    render(<Orders />);
    await act(() => loadOrders(async () => [ROW]));
    expect(screen.getByText("9007199254740993")).toBeTruthy();
    expect(screen.getByText("10.50")).toBeTruthy();
  });

  it.each([
    ["a row that does not fit", async () => [{ ...ROW, amount: 10.5 }], "rows[0].amount"],
    ["a failed request", () => Promise.reject(new Error("offline")), "offline"],
  ] as const)("says why it failed: %s", async (_, fetchRows, reason) => {
    render(<Orders />);
    await act(() => loadOrders(fetchRows));
    expect(screen.getByRole("status").textContent).toContain(reason);
  });

  it.each([
    ["answers", async () => [{ ...ROW, order_id: 1 }]],
    ["fails", () => Promise.reject(new Error("offline"))],
  ] as const)("keeps the newer result when an older request %s after it started", async (_, fetchOlder) => {
    const fetchNewer = () => new Promise<readonly JsonRow[]>((resolve) => setTimeout(() => resolve([ROW]), 5));
    render(<Orders />);
    await act(() => Promise.all([loadOrders(fetchOlder), loadOrders(fetchNewer)]));
    expect(orders.getSnapshot()).toMatchObject({ rowCount: 1, completeness: "complete" });
    expect(screen.getByText("9007199254740993")).toBeTruthy();
  });
});
