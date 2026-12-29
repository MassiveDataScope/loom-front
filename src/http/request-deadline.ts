import { ApiError } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";
import { Timer } from "../core/timer.js";
import { SAFE_METHODS } from "./safe-methods.js";

/** The longest delay a browser timer holds: a longer one overflows and fires at once. */
const MAX_LIMIT_MS = 2_147_483_647;

/**
 * The time one send has to get its answer's headers, and the body of a refusal. When it runs out its signal aborts
 * with the `ApiError` of the case: `timeout` for a `GET` or `HEAD`, which may be retried, and `unconfirmed` for a
 * command, as the server may have applied it. A slow query needs a longer limit, or none.
 */
export class RequestDeadline {
  private readonly controller = new AbortController();
  private cancelTimer: () => void = () => undefined;

  constructor(
    private readonly limitMs: number,
    private readonly method: string,
  ) {}

  /** @throws TypeError unless `limitMs` is a finite number above 0 that a timer can wait for. */
  static assertLimit(limitMs: number): void {
    if (Number.isFinite(limitMs) && limitMs > 0 && limitMs <= MAX_LIMIT_MS) return;
    throw new TypeError(`LoomClient needs a timeoutMs above 0 and at most ${MAX_LIMIT_MS}; got ${String(limitMs)}`);
  }

  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /**
   * Starts the time and sends. Gives up once `signal` aborts, even if `send` ignores it, and cancels the body of an
   * answer that arrives after that.
   *
   * @param signal - What the request goes out under: it must follow this deadline's own.
   */
  async headersOf(send: () => Promise<Response>, signal: AbortSignal): Promise<Response> {
    this.cancelTimer = Timer.schedule(() => this.expire(), this.limitMs);
    const answer = send();
    try {
      return await new AbortRace(signal).against(answer);
    } catch (error) {
      void answer.then((late) => late.body?.cancel()).catch(() => undefined);
      throw error;
    }
  }

  /** The time no longer runs: nothing aborts after this. */
  stop(): void {
    this.cancelTimer();
  }

  private expire(): void {
    this.controller.abort(SAFE_METHODS.has(this.method) ? ApiError.fromTimeout() : ApiError.fromUnknownOutcome());
  }
}
