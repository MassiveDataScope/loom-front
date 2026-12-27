import type { CsrfTokenSource } from "../core/index.js";

const HOST_PREFIX = "__Host-";
/** RFC 6265bis trims only spaces and tabs around a cookie pair; a Unicode space stays part of the name. */
const COOKIE_PAIR_PADDING: ReadonlySet<string> = new Set([" ", "\t"]);

/**
 * Reads the signed double-submit token the BFF emits as a script-readable cookie (architecture §4.5).
 * It is the only place in the library allowed to read `document.cookie`.
 */
export class CookieCsrfTokenSource implements CsrfTokenSource {
  /**
   * @param cookieName - Matched exactly, never by prefix. It must carry the `__Host-` prefix, which makes the
   *   browser refuse the cookie unless it is `Secure`, has no `Domain` and has `Path=/`, so a sibling
   *   subdomain cannot plant it.
   * @throws TypeError when `cookieName` lacks the `__Host-` prefix.
   */
  constructor(readonly cookieName: string = "__Host-loom-csrf") {
    if (!cookieName.startsWith(HOST_PREFIX) || cookieName.length === HOST_PREFIX.length) {
      throw new TypeError(`The CSRF cookie needs the ${HOST_PREFIX} prefix; got "${cookieName}"`);
    }
  }

  /**
   * The decoded token, or `null` when the cookie is missing, cannot be decoded, or appears more than once:
   * a duplicate means another cookie may be shadowing the real one.
   */
  loadCsrfToken(): string | null {
    const values = document.cookie
      .split(";")
      .map((pair) => CookieCsrfTokenSource.#withoutPadding(pair))
      // `startsWith(name=)`, not a slice up to "=": a nameless pair has no "=" and its value could pose as the name.
      .filter((pair) => pair.startsWith(`${this.cookieName}=`))
      .map((pair) => pair.slice(this.cookieName.length + 1));
    const [value] = values;
    if (value === undefined || values.length > 1) return null;
    try {
      return decodeURIComponent(value);
    } catch {
      return null;
    }
  }

  /** `pair` without the spaces and tabs around it. */
  static #withoutPadding(pair: string): string {
    let start = 0;
    let end = pair.length;
    while (start < end && COOKIE_PAIR_PADDING.has(pair.charAt(start))) start++;
    while (end > start && COOKIE_PAIR_PADDING.has(pair.charAt(end - 1))) end--;
    return pair.slice(start, end);
  }
}
