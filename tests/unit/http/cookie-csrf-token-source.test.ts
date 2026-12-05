// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { CookieCsrfTokenSource } from "../../../src/http";

function clearCookies(): void {
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

describe("CookieCsrfTokenSource", () => {
  afterEach(clearCookies);

  it("reads the default cookie the BFF emits", () => {
    document.cookie = "loom-csrf=abc123; path=/";
    expect(new CookieCsrfTokenSource("loom-csrf").loadCsrfToken()).toBe("abc123");
  });

  it("matches the cookie name exactly, not by prefix", () => {
    document.cookie = "loom-csrf-old=stale; path=/";
    document.cookie = "xloom-csrf=other; path=/";
    expect(new CookieCsrfTokenSource("loom-csrf").loadCsrfToken()).toBeNull();
  });

  it("decodes the value", () => {
    document.cookie = `loom-csrf=${encodeURIComponent("a b/c=")}; path=/`;
    expect(new CookieCsrfTokenSource("loom-csrf").loadCsrfToken()).toBe("a b/c=");
  });

  it("answers null when the cookie is missing", () => {
    expect(new CookieCsrfTokenSource("loom-csrf").loadCsrfToken()).toBeNull();
  });

  it("defaults to the __Host- prefixed name", () => {
    expect(new CookieCsrfTokenSource().cookieName).toBe("__Host-loom-csrf");
  });
});
