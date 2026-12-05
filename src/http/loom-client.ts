import createClient, { defaultPathSerializer, type Client } from "openapi-fetch";
import { ApiError, type CsrfTokenSource, type TokenSource } from "../core/index.js";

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
  /** Cookie policy; `"same-origin"` unless the BFF lives on another origin and the consumer asks for `"include"`. */
  readonly credentials?: RequestCredentials;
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

/**
 * Typed client for APIs built with loom. `Paths` comes from the contract the API publishes
 * (openapi-typescript); no route is typed by hand. Every non-2xx response and every network failure
 * surfaces as a thrown `ApiError`; an abort is rethrown untouched.
 *
 * Security (architecture §4.5):
 * - The credential and the CSRF token only go to `baseUrl`'s origin, compared with the WHATWG URL
 *   algorithm, never with text patterns.
 * - A request carrying a credential or a CSRF token never follows a redirect.
 * - The CSRF token only goes on state-changing methods, and only when `csrf` is configured.
 * - A credential that is not a well-formed header token is never sent.
 * - A path parameter of `.` or `..` is refused: it would turn the request into one for another route.
 */
export class LoomClient<Paths extends object> {
  /** The typed `openapi-fetch` client: `client.api.GET("/route")`. */
  readonly api: Client<Paths>;
  readonly #origin: string;
  readonly #fetch: (request: Request) => Promise<Response>;
  readonly #tokenSource?: TokenSource;
  readonly #csrf?: Required<CsrfOptions>;
  readonly #credentials: RequestCredentials;

  /**
   * @throws TypeError when `baseUrl` is relative outside a browser, where there is no page to resolve it
   *   against, or when it is not an http(s) URL.
   */
  constructor(options: LoomClientOptions) {
    const baseUrl = LoomClient.#absoluteBaseUrl(options.baseUrl);
    this.#origin = baseUrl.origin;
    this.#fetch = options.fetch ?? ((request) => globalThis.fetch(request));
    this.#tokenSource = options.tokenSource;
    this.#csrf = options.csrf && { headerName: DEFAULT_CSRF_HEADER, ...options.csrf };
    this.#credentials = options.credentials ?? "same-origin";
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
    return url;
  }

  /** openapi-fetch's own serialization, refusing a parameter that would become a dot segment. */
  static #serializedPath(pathname: string, params: Record<string, unknown>): string {
    const serialized = defaultPathSerializer(pathname, params);
    if (serialized.split("/").some((segment) => DOT_SEGMENT.test(segment))) {
      throw ApiError.fromClientFailure("invalid_path_parameter", "A path parameter may not be . or ..");
    }
    return serialized;
  }

  async #fetchGuarded(request: Request): Promise<Response> {
    const authorized = await this.#authorize(request);
    let response: Response;
    try {
      response = await this.#fetch(authorized);
    } catch (error) {
      throw this.#isAbort(error) ? error : ApiError.fromNetworkFailure(error);
    }
    if (!response.ok) throw await ApiError.fromResponse(response);
    return response;
  }

  /** The request with its credential and CSRF token when it goes to the API's origin, and the client's policies. */
  async #authorize(request: Request): Promise<Request> {
    const headers = new Headers(request.headers);
    let redirect = request.redirect;
    if (this.#isSameOrigin(request.url)) {
      const token = await this.#loadToken();
      if (token) {
        headers.set("Authorization", `Bearer ${this.#wellFormed(token, BEARER_TOKEN)}`);
        redirect = "error";
      }
      if (this.#csrf && this.#isStateChanging(request.method)) {
        const csrfToken = this.#csrf.source.loadCsrfToken();
        if (csrfToken) {
          headers.set(this.#csrf.headerName, this.#wellFormed(csrfToken, HEADER_TOKEN));
          redirect = "error";
        }
      }
    }
    return new Request(request, { headers, redirect, credentials: this.#credentials });
  }

  async #loadToken(): Promise<string | null> {
    if (!this.#tokenSource) return null;
    try {
      return await this.#tokenSource.loadToken();
    } catch {
      // The cause is dropped on purpose: a token source's error may quote the credential it failed on.
      throw ApiError.fromClientFailure("credentials_unavailable", "The credential could not be obtained");
    }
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
