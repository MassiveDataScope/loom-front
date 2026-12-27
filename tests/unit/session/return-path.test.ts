import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReturnPath } from "../../../src/session";

const ORIGIN = "https://app.example.test";

describe("ReturnPath", () => {
  beforeEach(() => vi.stubGlobal("location", new URL(`${ORIGIN}/login`)));
  afterEach(() => vi.unstubAllGlobals());

  it.each([
    ["/", "/"],
    ["/orders/7?tab=lines#total", "/orders/7?tab=lines#total"],
    [`${ORIGIN}/orders?x=1`, "/orders?x=1"],
    ["orders", "/orders"],
    ["/a/../b", "/b"],
    ["/search?q=a%2Fb", "/search?q=a%2Fb"],
    ["/files/a%2Fb", "/files/a%2Fb"],
    ["/café/€", "/caf%C3%A9/%E2%82%AC"],
  ])("keeps %j as %j", (url, path) => {
    expect(ReturnPath.from(url)?.path).toBe(path);
  });

  it.each([
    "//evil.test",
    "//evil.test/a",
    "/\\evil.test",
    "\\\\evil.test",
    "\\/evil.test",
    "https://evil.test/a",
    "http://app.example.test/a",
    "https://app.example.test.evil.test/a",
    "https://app.example.test:8443/a",
    "javascript:alert(1)",
    "data:text/html,x",
    `blob:${ORIGIN}/0b6c`,
    "https://ada@app.example.test/a",
    "https://ada:secret@app.example.test/a",
    "/%2F%2Fevil.test",
    "/%2f/evil.test",
    "/%5Cevil.test",
    "/%5c%5cevil.test",
    "/%252F%252Fevil.test",
    "/%09/evil.test",
    "/%0a/evil.test",
    "/\t/evil.test",
    "/\n/evil.test",
    "/a\u0000b",
    "/a\u007f",
    "/.//evil.test",
    "/..//evil.test",
    "/%2e%2e//evil.test",
    "/a/..//evil.test",
    `${ORIGIN}//evil.test`,
    "",
  ])("refuses %j", (url) => {
    expect(ReturnPath.from(url)).toBeNull();
  });

  it("is written as its path", () => {
    expect(String(ReturnPath.from("/a?b=1"))).toBe("/a?b=1");
  });

  it("answers null outside a page, where there is no origin to compare with", () => {
    vi.stubGlobal("location", undefined);
    expect(ReturnPath.from("/a")).toBeNull();
  });

  const fragments = fc.constantFrom(
    "/",
    "\\",
    ".",
    "..",
    "%2F",
    "%5C",
    "%2e",
    "%25",
    "%09",
    "\t",
    " ",
    ":",
    "@",
    "?",
    "#",
    "evil.test",
    "https:",
    "app.example.test",
  );

  it("never gives an address of another origin, even decoded once (property)", () => {
    const input = fc.oneof(
      fc.string(),
      fc.webUrl(),
      fc.array(fragments, { maxLength: 12 }).map((all) => all.join("")),
    );
    fc.assert(
      fc.property(input, (url) => {
        const path = ReturnPath.from(url)?.path;
        if (path === undefined) return;
        expect(new URL(path, ORIGIN).origin).toBe(ORIGIN);
        expect(path.startsWith("/")).toBe(true);
        expect(path.startsWith("//")).toBe(false);
      }),
      { numRuns: 3000 },
    );
  });
});
