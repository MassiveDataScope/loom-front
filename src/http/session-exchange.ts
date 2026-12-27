import { ApiError, type SessionGuard } from "../core/index.js";
import { AbortRace } from "../core/abort-race.js";

/** The methods that change nothing, so a refused one may always be sent again. */
const SAFE_METHODS = new Set(["GET", "HEAD"]);

/** Sends one request: authorised afresh, cancelled by `session`, and throwing an `ApiError` for a refusal. */
export type SendWithSession = (request: Request, session: AbortSignal) => Promise<Response>;

/**
 * The requests of a client with a session: each goes out under the session in force, and a 401 renews it and
 * repeats the request at most once. Nothing of one session is ever sent, or answered, under another.
 */
export class SessionExchange {
  constructor(
    private readonly guard: SessionGuard,
    private readonly send: SendWithSession,
  ) {}

  async fetch(request: Request): Promise<Response> {
    const session = this.guard.signal;
    const epoch = this.guard.epoch;
    // A credential the caller set is theirs to replace: nothing to renew for it.
    if (request.headers.has("Authorization")) return this.attempt(request, session);
    // Copied before it is sent: a body can only be read once. The copy holds nothing the client adds.
    const spare = request.clone();
    let isRepeating = false;
    try {
      return await this.attempt(request, session);
    } catch (error) {
      if (!SessionExchange.isSessionRefusal(error)) throw error;
      await this.renew(epoch, session, request.signal);
      // Only a server that says it refused the credential is known not to have applied the command.
      if (!SAFE_METHODS.has(request.method) && !error.challenge?.isCredentialRefused) throw error;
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

  private async renew(refusedEpoch: number, session: AbortSignal, caller: AbortSignal): Promise<void> {
    if (session.aborted) throw ApiError.fromSessionEnd();
    const isAlive = await new AbortRace(caller).against(this.guard.renew(refusedEpoch));
    // The session may have ended and another begun while this one was being renewed.
    if (!isAlive || session.aborted) throw ApiError.fromSessionEnd();
  }

  private async repeat(request: Request, session: AbortSignal): Promise<Response> {
    const epoch = this.guard.epoch;
    try {
      return await this.attempt(request, session);
    } catch (error) {
      if (!SessionExchange.isSessionRefusal(error) || !error.challenge?.isCredentialRefused) throw error;
      this.guard.reportRenewedRefusal(epoch);
      throw session.aborted ? ApiError.fromSessionEnd() : error;
    }
  }

  private static isSessionRefusal(error: unknown): error is ApiError {
    return error instanceof ApiError && error.isSessionRefusal;
  }
}
