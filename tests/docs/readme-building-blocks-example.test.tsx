import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Documentation } from "../support/documentation";
import { Warehouse } from "./readme-building-blocks-example";

afterEach(cleanup);

describe("the documented building blocks example", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-building-blocks-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-building-blocks-example.tsx"), "utf8"),
    );
  });

  it("names its region, tabs, status and link, and says the column type in words", () => {
    render(<Warehouse isLoading={false} parts={0} />);

    expect(screen.getByRole("region", { name: "Warehouse" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "New part" }).getAttribute("href")).toBe("/parts/new");
    expect(screen.getByText("No parts yet")).toBeTruthy();
    expect(screen.getByRole("status", { name: "Warehouse status" }).textContent).toBe("Parts0");
    expect(screen.getByRole("tabpanel", { name: "Parts" }).textContent).toContain("stock: int64");

    fireEvent.click(screen.getByRole("tab", { name: "History" }));
    expect(screen.getByRole("tabpanel", { name: "History" })).toBeTruthy();
  });

  it("shows progress while loading", () => {
    render(<Warehouse isLoading parts={0} />);

    expect(screen.getByRole("progressbar", { name: "Loading parts" })).toBeTruthy();
    expect(screen.queryByText("No parts yet")).toBeNull();
  });
});
