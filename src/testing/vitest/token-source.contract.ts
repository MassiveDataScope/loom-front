import { describe, expect, it } from "vitest";
import type { TokenSource } from "../../core/index.js";

/** Builds a source that holds `token`, or holds none when it is null. */
export type TokenSourceFactory = (token: string | null) => TokenSource;

/** What every `TokenSource` promises (its TSDoc), for the double and for any adapter alike. */
export function describeTokenSourceContract(name: string, makeSource: TokenSourceFactory): void {
  describe(`${name} honours the TokenSource contract`, () => {
    it("resolves the token it holds", async () => {
      await expect(makeSource("a-bearer-token").loadToken()).resolves.toBe("a-bearer-token");
    });

    it("resolves null when there is no token, never an empty string", async () => {
      await expect(makeSource(null).loadToken()).resolves.toBeNull();
    });

    it("resolves the same token on every call while it holds it", async () => {
      const source = makeSource("t-1");
      const first = await source.loadToken();
      await expect(source.loadToken()).resolves.toBe(first);
    });
  });
}
