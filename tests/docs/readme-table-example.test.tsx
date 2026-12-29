import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Stock } from "./readme-table-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(cleanup);

describe("the README table example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-table-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-table-example:end -->/.exec(
        readme,
      )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-table-example.tsx"), "utf8"));
  });

  it("sorts when asked, selects a row and turns the page", () => {
    render(<Stock />);
    const names = () => screen.getAllByRole("rowheader").map((cell) => cell.textContent);
    expect(names()).toEqual(["Axle", "Bolt"]);

    fireEvent.click(screen.getByRole("button", { name: "Part" }));
    expect(names()).toEqual(["Cam", "Bolt"]);

    fireEvent.click(screen.getByText("Bolt"));
    expect(screen.getByRole("row", { name: /^Bolt/ }).getAttribute("aria-selected")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(names()).toEqual(["Axle"]);
    expect(screen.getByText("3–3 of 3")).toBeTruthy();
  });
});
