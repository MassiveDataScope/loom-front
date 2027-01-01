import createClient, { defaultPathSerializer, type Client } from "openapi-fetch";
import { ApiError, type CsrfTokenSource, type SessionGuard, type TokenSource } from "../core/index.js";
import { LinkedAbort } from "../core/linked-abort.js";
import { HttpErrorResponse } from "./http-error-response.js";
import { LinkedBody } from "./linked-body.js";
import { RequestDeadline } from "./request-deadline.js";
import { SessionExchange } from "./session-exchange.js";

/** BFF mode's double-submit protection: the token's source, and the header it travels in. */
export interface CsrfOptions {
  readonly source: CsrfTokenSource;
  /** Defaults to `X-CSRF-Token`. */
  readonly headerName?: string;
}

export interface LoomClientOptions {
  /**
   * The API's base URL; its origin is the only one that ever receives a credential. In a browser it may be
   * relative (`"/api/v1"`), resolved against the page once, at construction. `http:` is accepted for trusted
   * internal networks (a VPC); anywhere else a bearer token must travel over `https:` (RFC 6750 §5.3).
   */
  readonly baseUrl: string;
  /** Bearer mode: the in-memory credential, asked on every request. Leave it out in BFF mode. */
  readonly tokenSource?: TokenSource;
  /** BFF mode: double-submit CSRF protection. Leave it out in bearer mode. */
  readonly csrf?: CsrfOptions;
  /**
   * The session to renew and repeat with (`Session` of the `session` entry). Leave it out on the client that signs
   * in, renews or signs out, so that a 401 of its own asks for no renewal. Once the session has ended this client
   * sends nothing to its own origin, so public calls that must work signed out need a client without `session` too.
   */
  readonly session?: SessionGuard;
  /** Cookie policy; `"same-origin"` unless the BFF lives on another origin and the consumer asks for `"include"`. */
  readonly credentials?: RequestCredentials;
  /**
   * How long each send may wait for the answer's headers, in milliseconds; no limit when left out. It covers the
   * headers only (and the body of a refusal): a successful body is never cut, however long it lasts. A `GET` or
   * `HEAD` that runs out fails with `timeout`, which may be retried; a command ends as `unconfirmed`, as the server
   * may have applied it. A slow query needs a client with a longer limit, or with none.
   */
  readonly timeoutMs?: number;
  readonly fetch?: (request: Request) => Promise<Response>;
}

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const DEFAULT_CSRF_HEADER = "X-CSRF-Token";
const WEB_PROTOCOLS = new Set(["http:", "https:"]);
/** RFC 6750 §2.1 `b64token`: anything else could break the header or smuggle a second one. */
const BEARER_TOKEN = /^[A-Za-z0-9\-._~+/]+=*$/;
/** Visible ASCII only, so a CSRF token can never split or extend the header it travels in. */
const HEADER_TOKEN = /^[\x21-\x7e]+$/;
/** A dot segment, which the URL parser would resolve into a different route. */
const DOT_SEGMENT = /^\.{1,2}$/;
/** The URL parser reads `%2e` as a dot, and `\` as `/` in http(s) URLs. */
const ENCODED_DOT = /%2e/gi;
const SEGMENT_SEPARATOR = /[\\/]/;

/**
 * Typed client for APIs built with loom. `Paths` comes from the contract the API publishes
 * (openapi-typescript); no route is typed by hand. Every non-2xx response and every network failure
 * surfaces as a thrown `ApiError`; an abort is rethrown untouched.
 *
 * With a `session`, for requests to `baseUrl`'s origin only:
 * - A 401 renews the session once and repeats the request at most once. `GET` and `HEAD` are always repeated;
 *   any other method only when the server said it refused the credential (`error="invalid_token"`). A request
 *   whose caller set `Authorization` is neither renewed nor repeated. A demand to confirm identity is passed on.
 *   A command whose refusal does not say so gets that 401 back even if the renewal fails, so that nothing invites
 *   sending it again.
 * - A 403 `csrf_rejected`, which the server answers without applying anything, is treated as that 401, whatever
 *   the method, within the same single repeat. A second one is passed on and the session is kept.
 * - Where the session can tell that the browser's credential is no longer its own, nothing is sent until it has
 *   been renewed, and an answer that arrived meanwhile is discarded: a read is sent again, a command fails with
 *   `unconfirmed`.
 * - A command never follows a redirect.
 * - Once the session ends, nothing is sent and what was in flight fails with `ApiError` `session_ended`.
 *
 * With `timeoutMs`, for requests to any origin:
 * - Each send has its own time, from the moment it is handed to `fetch` until the headers arrive; a repeat after a
 *   renewal gets another, and the renewal is not under it. A successful body is never cut.
 * - A `GET` or `HEAD` that runs out fails with `timeout`; a command ends as `unconfirmed` and is not sent again.
 * - A refusal whose body runs out keeps its status: the server has answered.
 * - A slow query needs a client with a longer limit, or with none.
 *
 * Security (architecture §4.5):
 * - The credential and the CSRF token only go to `baseUrl`'s origin, compared with the WHATWG URL
 *   algorithm, never with text patterns.
 * - A request carrying a credential or a CSRF token never follows a redirect, whoever set the header.
 * - The CSRF token only goes on state-changing methods, and only when `csrf` is configured.
 * - A credential that is not a well-formed header token is never sent.
 * - A path parameter that is not a primitive (or an array of them), that is empty or holds an empty item, or
 *   that would become a dot segment, is refused: it would turn the request into one for another route.
 *
 * The boundary is the origin, not the base path: every path on `baseUrl`'s origin receives the credential, so
 * the API should have an origin of its own. The guarantees hold while a request keeps the client's `fetch` and
 * `pathSerializer`; passing either per request (an openapi-fetch option) bypasses them.
 */
export class LoomClient<Paths extends object> {
  /** The typed `openapi-fetch` client: `client.api.GET("/route")`. */
  readonly api: Client<Paths>;
  readonly #origin: string;
  readonly #fetch: (request: Request) => Promise<Response>;
  readonly #tokenSource?: TokenSource;
  readonly #csrf?: Required<CsrfOptions>;
  readonly #credentials: RequestCredentials;
  readonly #timeoutMs?: number;
  readonly #sessionExchange?: SessionExchange;

  /**
   * @throws TypeError when `baseUrl` is relative outside a browser, where there is no page to resolve it
   *   against, when it is not an http(s) URL, when it carries a query, a fragment or userinfo, or when `timeoutMs`
   *   is not a number above 0 that a timer can wait for.
   */
  constructor(options: LoomClientOptions) {
    const baseUrl = LoomClient.#absoluteBaseUrl(options.baseUrl);
    this.#origin = baseUrl.origin;
    this.#fetch = options.fetch ?? ((request) => globalThis.fetch(request));
    this.#tokenSource = options.tokenSource;
    this.#csrf = options.csrf && {
      source: options.csrf.source,
      headerName: options.csrf.headerName ?? DEFAULT_CSRF_HEADER,
    };
    this.#credentials = options.credentials ?? "same-origin";
    if (options.timeoutMs !== undefined) RequestDeadline.assertLimit(options.timeoutMs);
    this.#timeoutMs = options.timeoutMs;
    this.#sessionExchange =
      options.session && new SessionExchange(options.session, (request, session) => this.#send(request, session));
    this.api = createClient<Paths>({
      baseUrl: baseUrl.href,
      fetch: (request) => this.#fetchGuarded(request),
      pathSerializer: (pathname, params) => LoomClient.#serializedPath(pathname, params),
    });
  }

  /** `baseUrl` resolved against the page, as a browser resolves `"/api/v1"` in the BFF's same-origin setup. */
  static #absoluteBaseUrl(baseUrl: string): URL {
    let url: URL;
    try {
      url = new URL(baseUrl, globalThis.location?.href);
    } catch {
      throw new TypeError(`LoomClient needs an absolute baseUrl outside a browser; got "${baseUrl}"`);
    }
    if (!WEB_PROTOCOLS.has(url.protocol)) throw new TypeError(`LoomClient needs an http(s) baseUrl; got "${baseUrl}"`);
    if (url.search || url.hash || url.username || url.password) {
      // Not quoted: userinfo would be a credential in the message.
      throw new TypeError("LoomClient needs a baseUrl without a query, a fragment or userinfo");
    }
    return url;
  }

  /**
   * openapi-fetch's own serialization, refusing a parameter that would leave its segment: an object's keys go
   * out unencoded, and a dot segment, even percent-encoded, is resolved into another route.
   */
  static #serializedPath(pathname: string, params: Record<string, unknown>): string {
    if (!Object.values(params).every((value) => LoomClient.#isPlainParameter(value))) {
      throw ApiError.fromClientFailure(
        "invalid_path_parameter",
        "A path parameter must be a string, a number or a boolean",
      );
    }
    if (Object.values(params).some((value) => LoomClient.#hasEmptyValue(value))) {
      throw ApiError.fromClientFailure("invalid_path_parameter", "A path parameter may not be empty");
    }
    const serialized = defaultPathSerializer(pathname, params);
    if (serialized.split(SEGMENT_SEPARATOR).some((segment) => DOT_SEGMENT.test(segment.replace(ENCODED_DOT, ".")))) {
      throw ApiError.fromClientFailure("invalid_path_parameter", "A path parameter may not be . or ..");
    }
    return serialized;
  }

  static #hasEmptyValue(value: unknown): boolean {
    if (!Array.isArray(value)) return value === "";
    return value.length === 0 || Array.from(value).some((item) => item === "" || item === undefined);
  }

  /** A primitive or an array of primitives; an absent value is left to openapi-fetch, as before. */
  static #isPlainParameter(value: unknown): boolean {
    const isPrimitive = (item: unknown) => ["string", "number", "boolean"].includes(typeof item);
    if (value === undefined || value === null) return true;
    return Array.isArray(value) ? value.every(isPrimitive) : isPrimitive(value);
  }

  async #fetchGuarded(request: Request): Promise<Response> {
    // Another origin's answers say nothing about the session, and it is told nothing of it.
    if (this.#sessionExchange && this.#isSameOrigin(request.url)) return this.#sessionExchange.fetch(request);
    return this.#send(request);
  }

  /** One send, authorised afresh, under the session in force and a time limit of its own where there are such. */
  async #send(request: Request, session?: AbortSignal): Promise<Response> {
    const deadline = this.#timeoutMs === undefined ? undefined : new RequestDeadline(this.#timeoutMs, request.method);
    if (!session && !deadline) return this.#exchange(await this.#authorize(request));
    const sources = [request.signal, session, deadline?.signal].filter((source) => source !== undefined);
    const link = new LinkedAbort(sources);
    try {
      const authorized = await this.#authorize(request, { signal: link.signal, session });
      // It may have been aborted while the credential was loaded, and an injected fetch may not check.
      link.signal.throwIfAborted();
      return await this.#exchange(authorized, link, deadline);
    } catch (error) {
      link.release();
      throw error;
    }
  }

  async #exchange(authorized: Request, link?: LinkedAbort, deadline?: RequestDeadline): Promise<Response> {
    try {
      const response = await this.#answerTo(authorized, link, deadline);
      // Read within the same time: the link cuts the body when it runs out.
      if (!response.ok) throw await new HttpErrorResponse(response).toApiError();
      return response;
    } finally {
      deadline?.stop();
    }
  }

  async #answerTo(authorized: Request, link?: LinkedAbort, deadline?: RequestDeadline): Promise<Response> {
    try {
      const response = await (link && deadline
        ? deadline.headersOf(() => this.#fetch(authorized), link.signal)
        : this.#fetch(authorized));
      return link ? LinkedBody.of(response, link) : response;
    } catch (error) {
      // An engine or an injected fetch may fail an aborted request with an error of its own.
      const signal = link?.signal ?? authorized.signal;
      if (signal.aborted) throw signal.reason;
      throw this.#isAbort(error) ? error : ApiError.fromNetworkFailure(error);
    }
  }

  /** The request with its credential and CSRF token when it goes to the API's origin, and the client's policies. */
  async #authorize(
    request: Request,
    { signal, session }: { signal?: AbortSignal; session?: AbortSignal } = {},
  ): Promise<Request> {
    const headers = new Headers(request.headers);
    if (this.#isSameOrigin(request.url)) await this.#attachCredentials(headers, request.method);
    // Under a session a followed command could be refused at the next address, renewed and applied again.
    const isSessionCommand = session !== undefined && this.#isStateChanging(request.method);
    const redirect = isSessionCommand || this.#carriesCredential(headers) ? "error" : request.redirect;
    return new Request(request, { headers, redirect, credentials: this.#credentials, ...(signal && { signal }) });
  }

  /** For requests to the API's origin only: the caller has checked it. */
  async #attachCredentials(headers: Headers, method: string): Promise<void> {
    const token = await this.#loadToken();
    if (token) headers.set("Authorization", `Bearer ${this.#wellFormed(token, BEARER_TOKEN)}`);
    if (!this.#csrf || !this.#isStateChanging(method)) return;
    const csrfToken = this.#loadCsrfToken(this.#csrf.source);
    if (csrfToken) headers.set(this.#csrf.headerName, this.#wellFormed(csrfToken, HEADER_TOKEN));
  }

  /** Whether the request carries a credential or a CSRF token, attached here or by the caller. */
  #carriesCredential(headers: Headers): boolean {
    return headers.has("Authorization") || headers.has(this.#csrf?.headerName ?? DEFAULT_CSRF_HEADER);
  }

  async #loadToken(): Promise<string | null> {
    if (!this.#tokenSource) return null;
    try {
      return await this.#tokenSource.loadToken();
    } catch {
      throw LoomClient.#credentialsUnavailable();
    }
  }

  #loadCsrfToken(source: CsrfTokenSource): string | null {
    try {
      return source.loadCsrfToken();
    } catch {
      throw LoomClient.#credentialsUnavailable();
    }
  }

  /** The cause is dropped on purpose: a source's error may quote the credential it failed on. */
  static #credentialsUnavailable(): ApiError {
    return ApiError.fromClientFailure("credentials_unavailable", "The credential could not be obtained");
  }

  /** The token itself; a malformed one fails without quoting it, as the header's own error would. */
  #wellFormed(token: string, grammar: RegExp): string {
    if (grammar.test(token)) return token;
    throw ApiError.fromClientFailure("credentials_unavailable", "The credential is not a well-formed header token");
  }

  #isSameOrigin(url: string): boolean {
    try {
      return new URL(url).origin === this.#origin;
    } catch {
      return false;
    }
  }

  #isStateChanging(method: string): boolean {
    return STATE_CHANGING_METHODS.has(method.toUpperCase());
  }

  #isAbort(error: unknown): boolean {
    return error instanceof Error && error.name === "AbortError";
  }
}
