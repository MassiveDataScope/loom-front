import type { ApiError } from "../core/index.js";

export interface ReconnectPolicyOptions {
  /** A number in [0, 1): `Math.random` unless given. */
  readonly random?: () => number;
}

const FIRST_CAP_MS = 1_000;
const MAX_CAP_MS = 30_000;
/** A longer wait asked by a server would overflow a browser timer and fire at once. */
const MAX_REQUESTED_MS = 3_600_000;
const RETRYABLE_STATUSES = new Set([408, 425, 429]);

/**
 * How long to wait before each attempt to connect again, and which failures deserve one.
 * The wait is random in [0, cap), and the cap doubles from 1 s up to 30 s until `reset`.
 */
export class ReconnectPolicy {
  private readonly random: () => number;
  private capMs = FIRST_CAP_MS;

  constructor({ random = Math.random }: ReconnectPolicyOptions = {}) {
    this.random = random;
  }

  /**
   * The wait before the next attempt; each call doubles the cap of the following one.
   *
   * @param requestedMs - The least the server asked to wait, honoured up to one hour.
   */
  nextDelayMs(requestedMs = 0): number {
    const randomMs = Math.floor(this.random() * this.capMs);
    this.capMs = Math.min(this.capMs * 2, MAX_CAP_MS);
    const boundedMs = Number.isNaN(requestedMs) ? 0 : Math.min(requestedMs, MAX_REQUESTED_MS);
    return Math.max(boundedMs, randomMs);
  }

  /** Brings the cap back to the beginning. */
  reset(): void {
    this.capMs = FIRST_CAP_MS;
  }

  /** Whether another attempt may succeed: a network failure, a timeout, a 408, 425, 429 or a 5xx. */
  mayRetry({ code, status }: ApiError): boolean {
    return (
      code === "network_error" ||
      code === "timeout" ||
      RETRYABLE_STATUSES.has(status) ||
      (status >= 500 && status <= 599)
    );
  }
}
