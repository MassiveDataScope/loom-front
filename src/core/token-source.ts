/**
 * Where `LoomClient` gets the bearer credential of each request (architecture §4.5).
 *
 * Contract:
 * - It is asked on **every** request, so a renewed token is used by the next one.
 * - The credential lives **only in memory**, owned by the consumer's implementation (usually its
 *   identity provider's certified OIDC library, Authorization Code + PKCE S256). loom-front never
 *   persists it, and it must never be kept in `localStorage`, `sessionStorage`, IndexedDB, a cookie
 *   readable by script, or a URL.
 * - It resolves `null` when there is no credential to send, which is the BFF mode: the browser holds only
 *   the BFF's session cookie.
 * - A rejection makes the request fail with `ApiError` `credentials_unavailable`; nothing is sent.
 */
export interface TokenSource {
  loadToken(): Promise<string | null>;
}
