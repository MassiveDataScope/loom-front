import { ApiError, type SessionGuard } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";

/** The methods that change nothing, so one may always be sent again. */
const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** An answer that arrived once the browser's credential had stopped being the session's. */
const STALE_ANSWER = Symbol("stale answer");

/** Sends one request: authorised afresh, cancelled by `session`, and throwing an `ApiError` for a refusal. */
export type SendWithSession = (request: Request, session: AbortSignal) => Promise<Response>;

/**
 * The requests of a client with a session: each goes out under the session in force, and a 401, or a 403
 * `csrf_rejected`, renews it and repeats the request at most once. Nothing of one session is ever sent, or
 * answered, under another.
 *
 * Where the browser holds the credential, it is compared before sending and again when the answer arrives. A
 * command that was answered is never sent again on that ground: it fails with `unconfirmed`.
 */
export class SessionExchange {
  constructor(
    private readonly guard: SessionGuard,
    private readonly send: SendWithSession,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const session = this.guard.signal;
    if (!this.isCurrent()) await this.renewCredential(session, request.signal);
    const epoch = this.guard.epoch;
    // A credential the caller set is theirs to replace: nothing to renew for a refusal of it.
    const isCallers = request.headers.has("Authorization");
    // Copied before it is sent: a body can only be read once. The copy holds nothing the client adds.
    const spare = request.clone();
    let isRepeating = false;
    try {
      return await this.answered(request, session);
    } catch (error) {
      const isStale = error === STALE_ANSWER;
      if (!isStale && (isCallers || !SessionExchange.isRefusal(error))) throw error;
      // Only a server that says it refused the credential or the CSRF value is known not to have applied it.
      const isUnapplied =
        SessionExchange.isCsrfRejection(error) || (error as ApiError).challenge?.isCredentialRefused === true;
      let outcome: unknown = null;
      if (!SAFE_METHODS.has(request.method) && !isUnapplied) outcome = isStale ? SessionExchange.unknown() : error;
      await this.renewKeeping(outcome, epoch, session, request.signal);
      isRepeating = true;
      return await this.repeat(spare, session);
    } finally {
      // Not awaited: the cancellation of one branch of a body settles only with the other's.
      if (!isRepeating) void spare.body?.cancel().catch(() => undefined);
    }
  }

  private async attempt(request: Request, session: AbortSignal): Promise<Response> {
    if (session.aborted) throw ApiError.fromSessionEnd();
    let response: Response;
    try {
      response = await this.send(request, session);
    } catch (error) {
      if (request.signal.aborted || !session.aborted) throw error;
      throw ApiError.fromSessionEnd();
    }
    if (!session.aborted) return response;
    void response.body?.cancel().catch(() => undefined);
    throw ApiError.fromSessionEnd();
  }

  /** An attempt whose answer is only passed on if the credential was still the session's when it arrived. */
  private async answered(request: Request, session: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await this.attempt(request, session);
    } catch (error) {
      // A refusal is dealt with as one, and no answer at all says nothing of anybody.
      const isAnswer = error instanceof ApiError && error.status !== 0 && !SessionExchange.isRefusal(error);
      throw isAnswer && !this.isCurrent() ? STALE_ANSWER : error;
    }
    if (this.isCurrent()) return response;
    void response.body?.cancel().catch(() => undefined);
    throw STALE_ANSWER;
  }

  private isCurrent(): boolean {
    return this.guard.isCredentialCurrent?.() !== false;
  }

  /** Renews so that the next send goes out under the session's own credential, or not at all. */
  private async renewCredential(session: AbortSignal, caller: AbortSignal): Promise<void> {
    await this.renew(this.guard.epoch, session, caller);
    if (!this.isCurrent()) throw ApiError.fromNetworkFailure(undefined);
  }

  /**
   * @param outcome - What a command that may have been applied ends with, renewed or not; `null` to go on and repeat.
   *   A retryable failure of the renewal must not take its place: it would invite sending the command twice.
   */
  private async renewKeeping(
    outcome: unknown,
    refusedEpoch: number,
    session: AbortSignal,
    caller: AbortSignal,
  ): Promise<void> {
    try {
      await this.renew(refusedEpoch, session, caller);
    } catch (failure) {
      const isOver = failure instanceof ApiError && failure.code === "session_ended";
      throw outcome === null || isOver || caller.aborted ? failure : outcome;
    }
    if (outcome !== null) throw outcome;
  }

  private async renew(refusedEpoch: number, session: AbortSignal, caller: AbortSignal): Promise<void> {
    if (session.aborted) throw ApiError.fromSessionEnd();
    const isAlive = await new AbortRace(caller).against(this.guard.renew(refusedEpoch));
    // The session may have ended and another begun while this one was being renewed.
    if (!isAlive || session.aborted) throw ApiError.fromSessionEnd();
  }

  private async repeat(request: Request, session: AbortSignal): Promise<Response> {
    if (!this.isCurrent()) await this.renewCredential(session, request.signal);
    const epoch = this.guard.epoch;
    try {
      return await this.answered(request, session);
    } catch (error) {
      if (error === STALE_ANSWER) {
        throw SAFE_METHODS.has(request.method) ? ApiError.fromNetworkFailure(undefined) : SessionExchange.unknown();
      }
      if (!SessionExchange.isSessionRefusal(error) || !error.challenge?.isCredentialRefused) throw error;
      this.guard.reportRenewedRefusal(epoch);
      throw session.aborted ? ApiError.fromSessionEnd() : error;
    }
  }

  private static unknown(): ApiError {
    return ApiError.fromClientFailure("unconfirmed", "The command was sent and its outcome is unknown");
  }

  private static isRefusal(error: unknown): boolean {
    return SessionExchange.isSessionRefusal(error) || SessionExchange.isCsrfRejection(error);
  }

  /** The CSRF value was not the one of the cookie's session: it may be stale, or the cookie another's. */
  private static isCsrfRejection(error: unknown): boolean {
    return error instanceof ApiError && error.status === 403 && error.code === "csrf_rejected";
  }

  private static isSessionRefusal(error: unknown): error is ApiError {
    return error instanceof ApiError && error.isSessionRefusal;
  }
}
