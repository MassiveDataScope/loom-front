import type { CsrfTokenSource, TokenSource } from "../core/index.js";

/** In-memory `TokenSource`: the bearer token an OIDC library would hand over, or none. */
export class MemoryTokenSource implements TokenSource {
  constructor(private readonly token: string | null) {}

  async loadToken(): Promise<string | null> {
    return this.token;
  }
}

/** In-memory `CsrfTokenSource`: the token a BFF would have set, or none. */
export class MemoryCsrfTokenSource implements CsrfTokenSource {
  constructor(private readonly token: string | null) {}

  loadCsrfToken(): string | null {
    return this.token;
  }
}
