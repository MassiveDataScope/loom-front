import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Export } from "./readme-csv-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the README CSV example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block = /<!-- readme-csv-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-csv-example:end -->/.exec(
      readme,
    )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-csv-example.tsx"), "utf8"));
  });

  it("offers the file to a role that may have it, and defuses the formula in it", async () => {
    let saved: Blob | undefined;
    URL.createObjectURL = (blob) => {
      saved = blob as Blob;
      return "blob:test/1";
    };
    URL.revokeObjectURL = () => undefined;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<Export account={{ id: "1", name: "Ana", roles: ["auditor"] }} />);

    fireEvent.click(screen.getByRole("button", { name: "Download CSV" }));
    expect(await saved?.text()).toBe(`part,stock\r\nAxle,4\r\n"'=Bolt",-5\r\n`);
  });

  it("asks for access otherwise", () => {
    render(<Export account={{ id: "2", name: "Luis", roles: ["viewer"] }} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Ask for access to download.")).toBeTruthy();
  });
});
