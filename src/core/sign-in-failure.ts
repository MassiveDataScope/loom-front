import { ApiError } from "./api-error.js";

export const SIGN_IN_FAILURES = ["rejected", "too_many_attempts", "unavailable", "offline"] as const;
export type SignInFailureKind = (typeof SIGN_IN_FAILURES)[number];

const TOO_MANY_REQUESTS = 429;
/** The client codes of a sign-in the server never answered. */
const UNANSWERED_CODES = new Set(["network_error", "timeout", "unconfirmed"]);

/**
 * What a failed sign-in may tell the person: never which part was wrong. It keeps nothing of the original error,
 * no message, code, detail or cause, so none of it can be shown or logged by accident.
 */
export class SignInFailure {
  readonly kind: SignInFailureKind;
  /** The wait the server asks for, on `too_many_attempts` only. */
  readonly retryAfterSeconds?: number;

  private constructor(kind: SignInFailureKind, retryAfterSeconds?: number) {
    this.kind = kind;
    this.retryAfterSeconds = retryAfterSeconds;
    Object.freeze(this);
  }

  /** Anything that is not a lack of answer, a 429 or a 5xx is `rejected`. */
  static from(error: unknown): SignInFailure {
    if (!(error instanceof ApiError)) return new SignInFailure("rejected");
    if (UNANSWERED_CODES.has(error.code)) return new SignInFailure("offline");
    if (error.status === TOO_MANY_REQUESTS) {
      return new SignInFailure("too_many_attempts", error.retryAfterSeconds);
    }
    return new SignInFailure(error.status >= 500 ? "unavailable" : "rejected");
  }

  /**
   * The failure a sign-in at a provider came back with, as the server wrote it in the address.
   *
   * @param value - `unavailable` is kept and any other text is `rejected`: anybody can write an address.
   * @returns `null` when the address says nothing.
   */
  static fromRedirect(value: string | null | undefined): SignInFailure | null {
    if (!value) return null;
    return new SignInFailure(value === "unavailable" ? "unavailable" : "rejected");
  }
}
