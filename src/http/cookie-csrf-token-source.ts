import type { CsrfTokenSource } from "../core/index.js";

/**
 * Reads the signed double-submit token the BFF emits as a script-readable cookie (architecture §4.5).
 * It is the only place in the library allowed to read `document.cookie`.
 */
export class CookieCsrfTokenSource implements CsrfTokenSource {
  /**
   * @param cookieName - Matched exactly, never by prefix. The `__Host-` prefix makes the browser refuse the
   *   cookie unless it is `Secure`, has no `Domain` and has `Path=/`, so a sibling subdomain cannot plant it.
   */
  constructor(readonly cookieName: string = "__Host-loom-csrf") {}

  /** The decoded token, or `null` when the cookie is missing or cannot be decoded. */
  loadCsrfToken(): string | null {
    const prefix = `${this.cookieName}=`;
    const entry = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(prefix));
    if (entry === undefined) return null;
    try {
      return decodeURIComponent(entry.slice(prefix.length));
    } catch {
      return null;
    }
  }
}
