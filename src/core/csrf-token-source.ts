/**
 * Where `LoomClient` gets the anti-CSRF token in BFF mode (architecture §4.5): the signed double-submit
 * token the BFF emits, bound to the session.
 *
 * Contract:
 * - Only used in BFF mode, on state-changing requests (POST, PUT, PATCH, DELETE) to the API's own origin.
 * - `null` means there is no token: the request goes without it, and the BFF refuses it.
 * - Bearer mode needs none: the browser never adds an `Authorization` header by itself.
 */
export interface CsrfTokenSource {
  loadCsrfToken(): string | null;
}
