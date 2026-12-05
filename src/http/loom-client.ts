import createClient, { type Client } from "openapi-fetch";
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
   * relative (`"/api/v1"`), resolved against the page once, at construction.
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

/**
 * Typed client for APIs built with loom. `Paths` comes from the contract the API publishes
 * (openapi-typescript); no route is typed by hand. Every non-2xx response and every network failure
 * surfaces as a thrown `ApiError`; an abort is rethrown untouched.
 *
 * Security (architecture §4.5):
 * - The credential and the CSRF token only go to `baseUrl`'s origin, compared with the WHATWG URL
 *   algorithm, never with text patterns.
 * - A request carrying a credential never follows a redirect.
 * - The CSRF token only goes on state-changing methods, and only when `csrf` is configured.
 */
export class LoomClient<Paths extends object> {
  /** The typed `openapi-fetch` client: `client.api.GET("/route")`. */
  readonly api: Client<Paths>;
  readonly #origin: string;
  readonly #fetch: (request: Request) => Promise<Response>;
  readonly #tokenSource?: TokenSource;
  readonly #csrf?: CsrfOptions;
  readonly #credentials: RequestCredentials;

  /**
   * @throws TypeError when `baseUrl` is relative outside a browser, where there is no page to resolve it
   *   against.
   */
  constructor(options: LoomClientOptions) {
    const baseUrl = LoomClient.#absoluteBaseUrl(options.baseUrl);
    this.#origin = baseUrl.origin;
    this.#fetch = options.fetch ?? ((request) => globalThis.fetch(request));
    this.#tokenSource = options.tokenSource;
    this.#csrf = options.csrf;
    this.#credentials = options.credentials ?? "same-origin";
    this.api = createClient<Paths>({ baseUrl: baseUrl.href, fetch: (request) => this.#fetchGuarded(request) });
  }

  /** `baseUrl` resolved against the page, as a browser resolves `"/api/v1"` in the BFF's same-origin setup. */
  static #absoluteBaseUrl(baseUrl: string): URL {
    try {
      return new URL(baseUrl, globalThis.location?.href);
    } catch {
      throw new TypeError(`LoomClient needs an absolute baseUrl outside a browser; got "${baseUrl}"`);
    }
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
        headers.set("Authorization", `Bearer ${token}`);
        redirect = "error";
      }
      const csrfToken = this.#isStateChanging(request.method) ? this.#csrf?.source.loadCsrfToken() : null;
      if (csrfToken && this.#csrf) headers.set(this.#csrf.headerName ?? DEFAULT_CSRF_HEADER, csrfToken);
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
