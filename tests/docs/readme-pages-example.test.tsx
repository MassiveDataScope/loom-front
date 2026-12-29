import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App, store } from "./readme-pages-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  store.client.clear();
  vi.unstubAllGlobals();
});

describe("the README example of turning pages", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-pages-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-pages-example:end -->/.exec(
        readme,
      )?.[1];

    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-pages-example.tsx"), "utf8"));
  });

  it("keeps the page on screen, marked as busy, until the next one arrives", async () => {
    let answerSecond: (response: Response) => void = () => undefined;
    const second = new Promise<Response>((resolve) => (answerSecond = resolve));
    vi.stubGlobal("fetch", async (request: Request) =>
      new URL(request.url).searchParams.get("page") === "1" ? Response.json({ names: ["Roadster"] }) : second,
    );

    render(<App />);
    await screen.findByText("Roadster");
    fireEvent.click(screen.getByText("Next page"));

    expect(screen.getByText("Roadster")).toBeTruthy();
    expect(screen.getByRole("list").getAttribute("aria-busy")).toBe("true");
    answerSecond(Response.json({ names: ["Tandem"] }));
    expect(await screen.findByText("Tandem")).toBeTruthy();
    expect(screen.getByRole("list").getAttribute("aria-busy")).toBe("false");
  });
});
