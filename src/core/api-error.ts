import type { AuthChallenge } from "./auth-challenge.js";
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
  "timeout",
  "query_running",
  "query_failed",
  "query_cancelled",
  "invalid_row",
  "event_too_large",
  "event_rejected",
  "event_stream_rejected",
  "session_ended",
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
  readonly challenge?: AuthChallenge;
  readonly cause?: unknown;
}

/** The keys of loom's error detail (`loom.http.asgi.ErrorField`); every other key is a public extra field. */
const LOOM_DETAIL_KEYS = new Set([
  "code",
  "message",
  "trace_id",
  "entity",
  "id",
  "violations",
  "committed",
  "reason",
  "missing",
]);
const RETRYABLE_STATUSES = new Set([429, 503]);
const NO_RESPONSE = 0;
const UNAUTHORIZED = 401;
/** loom's body code of a 401 that asks to confirm identity (step-up), readable when CORS hides the header. */
export const STEP_UP_CODE = "insufficient_authentication";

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
  /** What a 401 asks of the caller; absent for any other status. */
  readonly challenge?: AuthChallenge;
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
    this.challenge = init.status === UNAUTHORIZED ? init.challenge : undefined;
    this.explicitRetryable = init.isRetryable;
  }

  /** Whether trying again may succeed: the body's own answer, otherwise a 429 or a 503. */
  get isRetryable(): boolean {
    return this.explicitRetryable ?? RETRYABLE_STATUSES.has(this.status);
  }

  /** A 401 about the credential, which a session answers by renewing; a step-up demand is not one. */
  get isSessionRefusal(): boolean {
    const isStepUp = this.code === STEP_UP_CODE || this.challenge?.isConfirmationRequired === true;
    return this.status === UNAUTHORIZED && !isStepUp;
  }

  /**
   * Reads loom's error body, `{"detail": {code, message, trace_id, …}}`, already parsed. Never throws, and only
   * shows text the server put in a recognised field. Reading the bytes is the transport's job (`http`).
   *
   * @param body - The parsed JSON, or `undefined` when there was none or it could not be read.
   * @param challenge - What `AuthChallenge.fromUnauthorized` read of a 401; reading headers is the transport's job.
   */
  static fromLoomBody(status: number, body: unknown, retryAfterSeconds?: number, challenge?: AuthChallenge): ApiError {
    const root = JsonBody.from(body);
    const rawDetail = root.value("detail");
    const detail = root.object("detail");
    const message = detail.text("message") ?? (typeof rawDetail === "string" ? rawDetail : undefined);

    return new ApiError({
      status,
      code: detail.text("code") ?? `http_${status}`,
      challenge,
      message: message ?? `Request failed with status ${status}`,
      traceId: detail.text("trace_id"),
      entity: detail.text("entity"),
      entityId: detail.stringOrNumber("id"),
      violations: Violation.listFrom(detail.value("violations")),
      reason: detail.text("reason"),
      missing: detail.texts("missing"),
      isCommitted: detail.boolean("committed"),
      retryAfterSeconds,
      isRetryable: detail.boolean("retryable"),
      fields: detail.entriesExcept(LOOM_DETAIL_KEYS),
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

  /** No answer within the client's time limit to a request that changes nothing; trying again may work. */
  static fromTimeout(): ApiError {
    return new ApiError({
      status: NO_RESPONSE,
      code: "timeout",
      message: "The server did not answer in time",
      isRetryable: true,
    });
  }

  /** A command that went out and may have been applied: sending it again could apply it twice. */
  static fromUnknownOutcome(): ApiError {
    return ApiError.fromClientFailure("unconfirmed", "The command was sent and its outcome is unknown");
  }

  /** A failure on the client side, with its own code; trying again will not help. */
  static fromClientFailure(code: ClientErrorCode, message: string, cause?: unknown): ApiError {
    return new ApiError({ status: NO_RESPONSE, code, message, isRetryable: false, cause });
  }

  /** The session ended: nothing more is sent with it, and trying again will not help. */
  static fromSessionEnd(): ApiError {
    return ApiError.fromClientFailure("session_ended", "The session has ended");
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
}
