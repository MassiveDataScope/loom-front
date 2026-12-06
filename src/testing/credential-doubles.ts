import type { CsrfTokenSource } from "../core/index.js";

/** In-memory `CsrfTokenSource`: the token a BFF would have set, or none. */
export class MemoryCsrfTokenSource implements CsrfTokenSource {
  constructor(private readonly token: string | null) {}

  loadCsrfToken(): string | null {
    return this.token;
  }
}
