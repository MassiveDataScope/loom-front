import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Documentation } from "../support/documentation";
import { App, store } from "./readme-pages-example";

afterEach(() => {
  cleanup();
  store.client.clear();
  vi.unstubAllGlobals();
});

describe("the documented example of turning pages", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-pages-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-pages-example.tsx"), "utf8"),
    );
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
