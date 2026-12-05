import { JsonBody } from "./json-body.js";
import { Violation } from "./violation.js";

/**
 * Codes of the failures the library itself detects, before or instead of a server answer. A server's own
 * codes (loom's `detail.code`) are open: they belong to the API, not to this list.
 */
export const CLIENT_ERROR_CODES = [
  "network_error",
  "credentials_unavailable",
  "invalid_path_parameter",
  "request_failed",
  "missing_query_id",
  "over_budget",
  "stream_error",
  "stream_incomplete",
  "client_limit_exceeded",
  "unconfirmed",
  "query_running",
  "query_failed",
  "query_cancelled",
] as const;
export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];

export interface ApiErrorInit {
  readonly status: number;
  readonly code: string;
  readonly message: string;
  readonly traceId?: string;
  readonly entity?: string;
  readonly entityId?: string | number;
  readonly violations?: readonly Violation[];
  readonly reason?: string;
  readonly missing?: readonly string[];
  readonly isCommitted?: boolean;
  readonly retryAfterSeconds?: number;
  /** Overrides the status-based answer of `isRetryable`. */
  readonly isRetryable?: boolean;
  readonly fields?: Readonly<Record<string, unknown>>;
  readonly cause?: unknown;
}

/** The keys of loom's error detail (`loom.http.asgi.ErrorField`); every other key is a public extra field. */
const LOOM_DETAIL_KEYS = new Set(["code", "message", "trace_id", "entity", "id", "violations", "committed", "reason", "missing"]);
const RETRYABLE_STATUSES = new Set([429, 503]);
const NO_RESPONSE = 0;
/** Enough for any loom error body; a longer one is not read, so a hostile server cannot exhaust memory. */
const MAX_ERROR_BODY_BYTES = 64 * 1024;
/** One day: a longer wait would overflow a browser timer and fire at once. */
const MAX_RETRY_AFTER_SECONDS = 86_400;
/** RFC 9110 §10.2.3: `delay-seconds`, or an HTTP-date in the IMF-fixdate form every sender must use. */
const DELAY_SECONDS = /^\d+$/;
const IMF_FIXDATE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
/** Keys that would reparent an object a consumer merges the extra fields into. */
const PROTOTYPE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * The single error screens deal with, whatever the server or the network produced.
 * It reads only loom's error body, `{"detail": {code, message, trace_id, …}}`, and never copies the request's
 * headers, so it cannot carry a credential (architecture §4.5).
 */
export class ApiError extends Error {
  /** HTTP status, or 0 when no response was received. */
  readonly status: number;
  readonly code: string;
  readonly traceId?: string;
  readonly entity?: string;
  readonly entityId?: string | number;
  readonly violations: readonly Violation[];
  /** Why a 403 refused the caller, when loom says. */
  readonly reason?: string;
  /** What a 403 caller lacks, when loom says. */
  readonly missing?: readonly string[];
  /** Whether the command was applied before the failure; `undefined` when the server did not say. */
  readonly isCommitted?: boolean;
  readonly retryAfterSeconds?: number;
  /**
   * Public extra fields of the detail, beyond loom's own keys (for example a product's `query_id`). Only the top
   * level is free of prototype keys: the values are the server's JSON as parsed, so deep-merge them only with a
   * merge that ignores `__proto__`.
   */
  readonly fields: Readonly<Record<string, unknown>>;
  private readonly explicitRetryable?: boolean;

  constructor(init: ApiErrorInit) {
    super(init.message, init.cause === undefined ? undefined : { cause: init.cause });
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.traceId = init.traceId;
    this.entity = init.entity;
    this.entityId = init.entityId;
    this.violations = init.violations ?? [];
    this.reason = init.reason;
    this.missing = init.missing;
    this.isCommitted = init.isCommitted;
    this.retryAfterSeconds = init.retryAfterSeconds;
    this.fields = init.fields ?? {};
    this.explicitRetryable = init.isRetryable;
  }

  /** Whether trying again may succeed: the body's own answer, otherwise a 429 or a 503. */
  get isRetryable(): boolean {
    return this.explicitRetryable ?? RETRYABLE_STATUSES.has(this.status);
  }

  /**
   * Reads any non-2xx response. Never throws, and only shows text the server put in a recognised field.
   *
   * @param now - Epoch milliseconds, to turn an HTTP-date `Retry-After` into seconds.
   */
  static async fromResponse(response: Response, now: number = Date.now()): Promise<ApiError> {
    const status = response.status;
    const root = JsonBody.from(await ApiError.readJson(response));
    const rawDetail = root.value("detail");
    const detail = root.object("detail");
    const message = detail.text("message") ?? (typeof rawDetail === "string" ? rawDetail : undefined);

    return new ApiError({
      status,
      code: detail.text("code") ?? `http_${status}`,
      message: message ?? `Request failed with status ${status}`,
      traceId: detail.text("trace_id"),
      entity: detail.text("entity"),
      entityId: detail.stringOrNumber("id"),
      violations: Violation.listFrom(detail.value("violations")),
      reason: detail.text("reason"),
      missing: ApiError.textsOf(detail.array("missing")),
      isCommitted: detail.boolean("committed"),
      retryAfterSeconds: ApiError.retryAfterSecondsOf(response.headers.get("retry-after"), now),
      isRetryable: detail.boolean("retryable"),
      fields: ApiError.extraFieldsOf(detail),
    });
  }

  /** The server could not be reached; trying again may work. */
  static fromNetworkFailure(cause: unknown): ApiError {
    return new ApiError({
      status: NO_RESPONSE,
      code: "network_error",
      message: "The server could not be reached",
      isRetryable: true,
      cause,
    });
  }

  /** A failure on the client side, with its own code; trying again will not help. */
  static fromClientFailure(code: ClientErrorCode, message: string, cause?: unknown): ApiError {
    return new ApiError({ status: NO_RESPONSE, code, message, isRetryable: false, cause });
  }

  /**
   * Passes an `ApiError` through, including the library's own subclasses that carry their code (a broken
   * Arrow stream); wraps anything else as a client failure with `fallbackCode`.
   */
  static from(error: unknown, fallbackCode: ClientErrorCode): ApiError {
    if (error instanceof ApiError) return error;
    const message = error instanceof Error ? error.message : "Unexpected failure";
    return ApiError.fromClientFailure(fallbackCode, message, error);
  }

  private static async readJson(response: Response): Promise<unknown> {
    try {
      const text = await ApiError.readCappedText(response);
      return text === undefined ? undefined : JSON.parse(text);
    } catch {
      return undefined;
    }
  }

  /** The body as text, or `undefined` once it passes `MAX_ERROR_BODY_BYTES`; the rest is never downloaded. */
  private static async readCappedText(response: Response): Promise<string | undefined> {
    if (!response.body) return "";
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = "";
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        received += chunk.value.byteLength;
        if (received > MAX_ERROR_BODY_BYTES) return undefined;
        text += decoder.decode(chunk.value, { stream: true });
      }
      return text + decoder.decode();
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }

  private static textsOf(values: readonly unknown[]): string[] | undefined {
    const texts = values.filter((value): value is string => typeof value === "string" && value.length > 0);
    return texts.length > 0 ? texts : undefined;
  }

  private static retryAfterSecondsOf(header: string | null, now: number): number | undefined {
    if (!header) return undefined;
    if (DELAY_SECONDS.test(header)) return Math.min(Number(header), MAX_RETRY_AFTER_SECONDS);
    const date = IMF_FIXDATE.test(header) ? Date.parse(header) : Number.NaN;
    if (Number.isNaN(date)) return undefined;
    return Math.min(Math.max(0, Math.round((date - now) / 1000)), MAX_RETRY_AFTER_SECONDS);
  }

  private static extraFieldsOf(detail: JsonBody): Record<string, unknown> {
    const extra = detail.keys().filter((key) => !LOOM_DETAIL_KEYS.has(key) && !PROTOTYPE_KEYS.has(key));
    return Object.fromEntries(extra.map((key) => [key, detail.value(key)]));
  }
}
