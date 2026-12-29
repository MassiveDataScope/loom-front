# Security

Use this to set up credentials safely in the browser and on the server. Import `LoomClient` and `CookieCsrfTokenSource` from `@massivedatascope/loom-front/http`.

The playground has no section for this.

To report a vulnerability, see [SECURITY.md](https://github.com/MassiveDataScope/loom-front/blob/master/SECURITY.md).
What follows summarizes the security design.

## BFF mode (recommended)

- The browser never holds access or refresh tokens, only the BFF's session cookie, with the `__Host-` prefix,
  `HttpOnly`, `Secure` and `SameSite=Lax` or `Strict`. The BFF runs OAuth as a confidential client.
- Configure `LoomClient` without a `tokenSource`, with `credentials: "same-origin"` (the default).
- CSRF protection uses the signed double-submit cookie pattern: the BFF issues `__Host-loom-csrf`, readable by
  JavaScript and bound to the session with an HMAC; `CookieCsrfTokenSource` reads it and `LoomClient` sends it in
  `X-CSRF-Token`, only on POST, PUT, PATCH and DELETE, and only to the same origin.
- With a [session](session.md), the CSRF source of its client is the `CookieSessionGateway`, built over
  `CookieCsrfTokenSource`. It serves the value of the account on screen and compares it with the cookie, so a tab
  notices that the cookie is now another session's. The source is required: without it the tab cannot tell, and
  requests and sign-out go out as whoever the cookie says.

Without a session:

```ts
const client = new LoomClient<paths>({ baseUrl: "/api/v1", csrf: { source: new CookieCsrfTokenSource() } });
```

## Bearer mode (no BFF)

- Authorization Code with PKCE S256 (RFC 9700), never the implicit flow. The consumer implements it in its
  `TokenSource`, with its identity provider's OIDC library: loom-front neither implements OAuth nor stores tokens.
- The token lives in memory only: never in `localStorage`, `sessionStorage`, IndexedDB, a JavaScript-readable
  cookie or the URL. `TokenSource.loadToken()` is called on every request.
- No CSRF token: the browser never adds `Authorization` on its own.

## What `LoomClient` guarantees

- The token and the CSRF token travel only to the origin of `baseUrl`, compared with the WHATWG URL algorithm on
  the resolved URL, never with text patterns (the lesson of Angular's CVE-2025-66035).
- A request carrying a credential or a CSRF token never follows a redirect, whether `LoomClient` or the caller
  configured it.
- A path parameter that is not a primitive (or an array of primitives), that is empty or holds an empty item,
  or that would end up as `.` or `..` (including the encoded `%2e`), is rejected with `invalid_path_parameter`:
  it would turn the request into a different route. The types refuse `null` and `undefined`, but nothing checks them at
  run time: the request then goes out with the placeholder, such as `{id}`, in its path.
- A `baseUrl` with a query, a fragment or embedded credentials is rejected when the client is constructed.
- A token that is not a well-formed header token is not sent (`credentials_unavailable`).
- Errors carry no secrets: `ApiError` does not copy request headers, and a `TokenSource` or `CsrfTokenSource`
  failure is reported without its cause.
- An error body is read up to 64 KiB at most; `Retry-After` is accepted only when it matches its grammar, and up
  to one day.
- `http:` is accepted for trusted internal networks (a VPC); anywhere else the token must travel over `https:`
  (RFC 6750 §5.3). In BFF mode over `http:` there is no `__Host-` cookie (it requires `Secure`), so state-changing
  requests fail closed: dropping the prefix is not the fix.

Limits worth knowing:

- The boundary is the origin, not the base path: every path on the origin of `baseUrl` receives the token. Give
  the API its own origin instead of sharing a host with other services behind a path-based load balancer.
- The guarantees hold while requests use the client's `fetch` and `pathSerializer`; overriding either per request
  (an `openapi-fetch` option) bypasses them.
- `ApiError.fields` filters prototype keys at the first level only: if you deep-merge it, use a function that
  ignores `__proto__`.
- `openapi-fetch` is pinned to an exact version because the guards depend on its behavior: every upgrade is
  reviewed as a security change.

The linter forbids `eval`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML` and the other HTML sinks,
IndexedDB and Cache Storage, browser storage outside `ui/preference-store.ts`, and `document.cookie` outside
`http/cookie-csrf-token-source.ts`. It is a guardrail, not a boundary: code review is still required.

## What the server must do

- Headers: a CSP without `unsafe-inline` or `unsafe-eval`, `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, `Referrer-Policy` and `frame-ancestors`.
- BFF: compare the CSRF cookie with the CSRF header (an HMAC bound to the session), and reject state-changing
  methods that arrive with `Sec-Fetch-Site: cross-site`.
- Short-lived tokens, revoked on sign-out.

For a [session](session.md), in both modes:

- 401 only when the credential is missing or no longer valid, with `WWW-Authenticate` carrying
  `error="invalid_token"`: without it a refused command is not repeated. 403 for a missing permission. 503 when the
  session cannot be checked, never 401.
- Sign-out is idempotent, succeeds for a session that had already expired, and closes the identity provider's session
  too.
- Live connections are closed when their session ends.

With a cookie, also:

- Set the session cookie and the CSRF cookie in the same response.
- Sign the CSRF value and bind it to the session. Require it on every change, sign-out included; answer a mismatch
  with 403 and the code `csrf_rejected` before anything runs.
- Reading the account is `no-store`, and restores the same CSRF value if its cookie was lost.
- Same site and no CORS. Require `Sec-Fetch-Site: same-origin` or a matching `Origin` on changes, signing in
  included.
- If sign-out sends `Clear-Site-Data`, limit it to `"cache"`: `"storage"` would wipe preferences, and `"cookies"`
  other products' cookies.

## Traceability

| Control                                                                                                                     | ISO/IEC 27001:2022 Annex A | OWASP / IETF                                                       |
| --------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| BFF or PKCE, never the implicit flow                                                                                        | 8.5                        | RFC 9700; OAuth 2.0 for Browser-Based Apps                         |
| Token in memory only, sent only to its origin, never in the URL, no redirects                                               | 8.5, 8.24                  | ASVS (tokens, web front end); Session Management Cheat Sheet       |
| Rejection of non-primitive or `.`/`..` path parameters, of a `baseUrl` with a query or credentials, and of malformed tokens | 8.9, 8.26, 8.28            | ASVS (input validation); OWASP Top 10 A01, A05                     |
| CSRF: signed double-submit cookie in BFF mode; none needed in bearer mode                                                   | 8.26, 8.28                 | CSRF Prevention Cheat Sheet (signed double-submit, Fetch Metadata) |
| Errors without secrets; bounded error bodies                                                                                | 8.28                       | ASVS (error handling, resources)                                   |
| No dynamic HTML or JavaScript; CSP-compatible                                                                               | 8.26, 8.28                 | ASVS (web front end); Content Security Policy Cheat Sheet          |
| Dependency audit, lockfile, actions pinned by SHA                                                                           | 8.25, 8.28                 | ASVS (configuration and dependencies)                              |
| Security review before release                                                                                              | 8.25, 8.29                 | —                                                                  |
