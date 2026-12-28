import { MemoryTokenSource } from "../../src/testing";

/** Stands in for the product's OIDC library: it gives access tokens and ends the session at the provider. */
class IdentityProvider {
  private readonly issued = new MemoryTokenSource("access-token");

  accessToken(signal: AbortSignal): Promise<string | null> {
    signal.throwIfAborted();
    return this.issued.loadToken();
  }

  signOut(token: string | null): Promise<void> {
    return Promise.resolve(void token);
  }
}

export const identityProvider = new IdentityProvider();
