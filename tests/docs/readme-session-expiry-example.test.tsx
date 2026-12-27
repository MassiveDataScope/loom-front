import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JsdomDialog } from "../support/jsdom-dialog";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A server whose session closes in two minutes unless extended. */
class Server {
  readonly asked: string[] = [];

  readonly answer = async (request: Request): Promise<Response> => {
    const route = `${request.method} ${new URL(request.url).pathname}`;
    this.asked.push(route);
    if (route === "GET /api/v1/auth/session") return Response.json({ id: "u-1", name: "Ada", roles: [] });
    const isExtended = this.asked.includes("POST /api/v1/auth/session/extend");
    return Response.json({ idleSeconds: isExtended ? 1800 : 120, maxSeconds: 28_800 });
  };
}

describe("the README expiry warning example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-session-expiry-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-session-expiry-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-session-expiry-example.tsx"), "utf8"));
  });

  it("warns before the session closes and extends it on request", async () => {
    JsdomDialog.install();
    const server = new Server();
    vi.stubGlobal("fetch", server.answer);
    // The example builds its clients as it is loaded, so it is loaded once the server is in place.
    const { ClosingWarning } = await import("./readme-session-expiry-example");
    const { session } = await import("./readme-session-example");
    render(<ClosingWarning />);
    await session.start();

    fireEvent.click(await screen.findByRole("button", { name: "Stay signed in" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.asked).toContain("POST /api/v1/auth/session/extend");
  });
});
