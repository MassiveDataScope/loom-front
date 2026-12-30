import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Documentation } from "../support/documentation";
import { JsdomDialog } from "../support/jsdom-dialog";
import { AboutOrder } from "./readme-dialog-example";

beforeAll(() => JsdomDialog.install());
afterEach(cleanup);

describe("the documented dialog example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-dialog-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-dialog-example.tsx"), "utf8"),
    );
  });

  it("opens a dialog named by its title and closes it on Escape", () => {
    render(<AboutOrder id="ord-7" />);

    fireEvent.click(screen.getByRole("button", { name: "Details" }));
    const dialog = screen.getByRole("dialog", { name: "Order ord-7" });
    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
