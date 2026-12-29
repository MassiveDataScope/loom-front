import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Documentation } from "../support/documentation";
import { CreateTable } from "./readme-example";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the README example (SC-006)", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-example.tsx"), "utf8"),
    );
  });

  it("shows a loom validation error with its fields", async () => {
    const fetchMock = vi.fn<(request: Request) => Promise<Response>>(async () =>
      Response.json(
        {
          detail: {
            code: "rule_violations",
            message: "The table cannot be created",
            trace_id: "t-1",
            violations: [{ field: "name", message: "already exists" }],
          },
        },
        { status: 422 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<CreateTable />);

    fireEvent.click(screen.getByRole("button", { name: "Create table" }));
    const alert = await screen.findByRole("alert");

    expect(within(alert).getByText("The table cannot be created")).toBeTruthy();
    expect(within(alert).getByText("name")).toBeTruthy();
    expect(within(alert).getByText("already exists")).toBeTruthy();
    expect(alert.textContent).toContain("t-1");
    expect(new URL(fetchMock.mock.calls[0]?.[0].url ?? "").pathname).toBe("/api/v1/tables");
  });
});
