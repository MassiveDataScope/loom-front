// @vitest-environment jsdom
import { afterEach, vi } from "vitest";
import { CookieCsrfTokenSource } from "../../src/http";
import { MemoryCsrfTokenSource } from "../support/credential-doubles";
import { describeCsrfTokenSourceContract } from "./csrf-token-source.contract";

afterEach(() => vi.restoreAllMocks());

describeCsrfTokenSourceContract("MemoryCsrfTokenSource", (token) => new MemoryCsrfTokenSource(token));
describeCsrfTokenSourceContract("CookieCsrfTokenSource", (token) => {
  // jsdom refuses __Host- cookies on its http page: the cookie string the browser would expose is stubbed.
  vi.spyOn(document, "cookie", "get").mockReturnValue(token === null ? "theme=dark" : `theme=dark; __Host-loom-csrf=${token}`);
  return new CookieCsrfTokenSource();
});
