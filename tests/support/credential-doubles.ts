import type { TokenSource } from "../../src/core";

/** In-memory `TokenSource`: the bearer token an OIDC library would hand over, or none. */
export class MemoryTokenSource implements TokenSource {
  constructor(private readonly token: string | null) {}

  async loadToken(): Promise<string | null> {
    return this.token;
  }
}
