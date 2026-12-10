import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { App, notices } from "./readme-notices-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  notices.clear();
});

describe("the README notices example (SC-001)", () => {
  it("is exactly the code this test runs, in fewer than 15 lines", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-notices-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-notices-example:end -->/.exec(
        readme,
      )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-notices-example.tsx"), "utf8"));
    expect(block?.trimEnd().split("\n").length).toBeLessThan(15);
  });

  it("shows and announces the notice the product raises", () => {
    render(<App />);

    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    expect(screen.getByRole("listitem").textContent).toContain("Export ready");
    expect(screen.getByRole("status").textContent).toBe("Success: Export ready");
  });
});
