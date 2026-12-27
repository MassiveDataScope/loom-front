import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { identityProvider } from "./identity-provider";
import { client, session } from "./readme-session-token-example";

const ROOT = join(import.meta.dirname, "..", "..");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the README session example with a token", () => {
  it("is exactly the code this test runs", () => {
    const readme = readFileSync(join(ROOT, "README.md"), "utf8");
    const block =
      /<!-- readme-session-token-example:start -->\s*```ts\n([\s\S]*?)```\s*<!-- readme-session-token-example:end -->/.exec(
        readme,
      )?.[1];
    expect(block).toBe(readFileSync(join(import.meta.dirname, "readme-session-token-example.ts"), "utf8"));
  });

  it("sends the provider's token, and hands it back to be revoked", async () => {
    const sent: Request[] = [];
    vi.stubGlobal("fetch", async (request: Request) => {
      sent.push(request);
      return Response.json({ id: "u-1", name: "Ada", roles: [], tables: [] });
    });
    const signOut = vi.spyOn(identityProvider, "signOut");

    await session.start();
    await client.api.GET("/tables");
    await session.signOut();

    expect(sent.map((request) => request.headers.get("authorization"))).toEqual([
      "Bearer access-token",
      "Bearer access-token",
    ]);
    expect(signOut).toHaveBeenCalledExactlyOnceWith("access-token");
    expect(session.getSnapshot()).toMatchObject({ state: "ended", signOutState: "confirmed" });
  });
});
