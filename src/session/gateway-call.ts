import { ApiError } from "../core/index.js";

/** A call the product or a consumer's gateway makes to its server, with its failures made safe to pass on. */
export class GatewayCall {
  /**
   * An `ApiError` and an abort pass through. Anything else is replaced, cause and all: the product's own error may
   * quote a credential.
   */
  static failureOf(error: unknown): unknown {
    const isAbort = error instanceof Error && error.name === "AbortError";
    return error instanceof ApiError || isAbort ? error : ApiError.fromNetworkFailure(undefined);
  }

  /**
   * @param refused - What to answer when the server refuses the credential (401, other than a step-up demand).
   * @throws ApiError when it could not be known.
   */
  static async orRefused<T>(call: () => Promise<T>, refused: T): Promise<T> {
    try {
      return await call();
    } catch (error) {
      if (error instanceof ApiError && error.isSessionRefusal) return refused;
      throw GatewayCall.failureOf(error);
    }
  }
}
