import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { JsdomPopover } from "../support/jsdom-popover";
import { Documentation } from "../support/documentation";
import { RowActions } from "./readme-popovers-example";

beforeAll(() => JsdomPopover.install());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the documented popovers example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-popovers-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-popovers-example.tsx"), "utf8"),
    );
  });

  it("copies the id and offers the actions, each described and named", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const onDelete = vi.fn();
    render(<RowActions id="ord-7" onDelete={onDelete} />);

    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copy the order id" })));
    fireEvent.click(screen.getByRole("button", { name: "Order actions" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));

    expect(writeText).toHaveBeenCalledWith("ord-7");
    expect(onDelete).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "About" }));
    expect(screen.getByRole("dialog", { name: "About this order" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh" }).getAttribute("aria-describedby")).toBeTruthy();
  });
});
