import { ApiError } from "../core/index.js";

/**
 * The failure of a call to the server, made safe to pass on: an `ApiError` and an abort pass through. Anything else
 * is replaced, cause and all: the product's own error may quote a credential.
 */
export function gatewayFailureOf(error: unknown): unknown {
  const isAbort = error instanceof Error && error.name === "AbortError";
  return error instanceof ApiError || isAbort ? error : ApiError.fromNetworkFailure(undefined);
}

/**
 * Makes a call to the server, with its failures made safe to pass on.
 *
 * @param refused - What to answer when the server refuses the credential (401, other than a step-up demand).
 * @throws ApiError when it could not be known.
 */
export async function callUnlessRefused<T>(call: () => Promise<T>, refused: T): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof ApiError && error.isSessionRefusal) return refused;
    throw gatewayFailureOf(error);
  }
}
