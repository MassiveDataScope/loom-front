import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryEventStream } from "../../src/testing";
import { App } from "./readme-session-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A server with one account, its two cookies played by the CSRF one that scripts can read. */
class Server {
  readonly requests: Request[] = [];
  readonly events = new MemoryEventStream();
  isSignedIn = false;
  canSignOut = false;

  readonly answer = async (request: Request): Promise<Response> => {
    this.requests.push(request);
    switch (`${request.method} ${new URL(request.url).pathname}`) {
      case "POST /api/v1/auth/password": {
        const { password } = (await request.json()) as { password: string };
        if (password !== "right") return Response.json({ detail: { code: "account_locked" } }, { status: 401 });
        this.isSignedIn = true;
        return Response.json({});
      }
      case "GET /api/v1/auth/session":
        if (!this.isSignedIn) return new Response(null, { status: 401 });
        return Response.json({ id: "u-1", name: "Ada", roles: ["reader"] });
      case "POST /api/v1/auth/logout":
        if (!this.canSignOut) return new Response(null, { status: 503 });
        this.isSignedIn = false;
        return Response.json({});
      default: {
        const { headers, signal } = request;
        return this.events.open({ headers: Object.fromEntries(headers), signal, redirect: "error" });
      }
    }
  };

  sentTo(path: string): Request[] {
    return this.requests.filter((request) => new URL(request.url).pathname === `/api/v1${path}`);
  }
}

class SignInForm {
  static submit(password: string): void {
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  }
}

describe("the README session example", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-session-example:start -->\s*```tsx\n([\s\S]*?)```\s*<!-- readme-session-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-session-example.tsx"), "utf8"));
  });

  it("refuses without a hint, signs in, signs out and asks again until the server confirms", async () => {
    const server = new Server();
    vi.stubGlobal("fetch", server.answer);
    vi.spyOn(document, "cookie", "get").mockImplementation(() => (server.isSignedIn ? "__Host-loom-csrf=c-1" : ""));
    render(<App />);
    await screen.findByRole("button", { name: "Sign in" });

    SignInForm.submit("wrong");
    expect(await screen.findByText("We could not sign you in. Check your details and try again.")).toBeTruthy();
    expect(document.body.textContent).not.toContain("account_locked");

    SignInForm.submit("right");
    fireEvent.click(await screen.findByRole("button", { name: /Ada/ }));
    await vi.waitFor(() => expect(server.sentTo("/readings/events")).toHaveLength(1));
    const [stream] = server.sentTo("/readings/events");

    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(stream?.signal.aborted).toBe(true);

    server.canSignOut = true;
    fireEvent.click(retry);
    await vi.waitFor(() => expect(server.sentTo("/auth/logout")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(server.sentTo("/auth/logout").map((request) => request.headers.get("x-csrf-token"))).toEqual(["c-1", "c-1"]);
  });
});
