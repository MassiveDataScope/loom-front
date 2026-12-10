import { describe, expect, it } from "vitest";
import type { CsrfTokenSource } from "../../core/index.js";

/** Builds a source whose BFF set `token`, or set nothing when it is null. */
export type CsrfSourceFactory = (token: string | null) => CsrfTokenSource;

/** What every `CsrfTokenSource` promises (its TSDoc), for the double and for each adapter alike. */
export function describeCsrfTokenSourceContract(name: string, makeSource: CsrfSourceFactory): void {
  describe(`${name} honours the CsrfTokenSource contract`, () => {
    it("answers the token the BFF set, synchronously", () => {
      expect(makeSource("a-signed-token").loadCsrfToken()).toBe("a-signed-token");
    });

    it("answers null when there is no token, never an empty string", () => {
      expect(makeSource(null).loadCsrfToken()).toBeNull();
    });

    it("answers the same token on every call", () => {
      const source = makeSource("t-1");
      const first = source.loadCsrfToken();
      expect(source.loadCsrfToken()).toBe(first);
    });
  });
}
