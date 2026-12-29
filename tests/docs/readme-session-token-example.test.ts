import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Documentation } from "../support/documentation";
import { identityProvider } from "./identity-provider";
import { client, session } from "./readme-session-token-example";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("the documented session example with a token", () => {
  it("is exactly the code this test runs", () => {
    expect(Documentation.ofRepository().example("readme-session-token-example")).toBe(
      readFileSync(join(import.meta.dirname, "readme-session-token-example.ts"), "utf8"),
    );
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
