// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookieCsrfTokenSource } from "../../../src/http";

const NAME = "__Host-loom-csrf";

/** jsdom refuses `__Host-` cookies on its http page: the cookie string the browser would expose is stubbed. */
function withCookies(cookies: string): void {
  vi.spyOn(document, "cookie", "get").mockReturnValue(cookies);
}

afterEach(() => vi.restoreAllMocks());

describe("CookieCsrfTokenSource", () => {
  it("reads the default cookie the BFF emits", () => {
    withCookies(`theme=dark; ${NAME}=abc123`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBe("abc123");
  });

  it("matches the cookie name exactly, not by prefix", () => {
    withCookies(`${NAME}-old=stale; x${NAME}=other`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBeNull();
  });

  it("decodes the value", () => {
    withCookies(`${NAME}=${encodeURIComponent("a b/c=")}`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBe("a b/c=");
  });

  it("answers null when the cookie is missing or cannot be decoded", () => {
    withCookies("theme=dark");
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBeNull();
    withCookies(`${NAME}=%E0%A4%A`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBeNull();
  });

  it("ignores a cookie whose name only matches after trimming Unicode spaces, which a sibling subdomain can plant", () => {
    withCookies(`\u2000${NAME}=planted`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBeNull();
    withCookies(`\u00a0${NAME}=planted; ${NAME}=real`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBe("real");
  });

  it("ignores a nameless cookie whose value looks like the name (final review F2)", () => {
    withCookies(`${NAME}X; ${NAME}=real`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBe("real");
  });

  it("answers null when two cookies share the name: a tossed cookie may shadow the real one", () => {
    withCookies(`${NAME}=planted; ${NAME}=real`);
    expect(new CookieCsrfTokenSource().loadCsrfToken()).toBeNull();
  });

  it.each(["loom-csrf", "__Secure-loom-csrf", "__host-loom-csrf", "__Host-"])(
    "refuses the unprotected name %j",
    (name) => {
      expect(() => new CookieCsrfTokenSource(name)).toThrow(TypeError);
    },
  );

  it("defaults to the __Host- prefixed name", () => {
    expect(new CookieCsrfTokenSource().cookieName).toBe(NAME);
  });
});
