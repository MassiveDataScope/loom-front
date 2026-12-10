import type { CsrfTokenSource } from "../../../src/core";
import { describeCsrfTokenSourceContract } from "../../../src/testing/vitest";

/** Answers some other token than the one the BFF set. */
class WrongCsrfTokenSource implements CsrfTokenSource {
  constructor(private readonly token: string | null) {}

  loadCsrfToken(): string | null {
    return this.token === null ? null : `${this.token}-other`;
  }
}

/** Answers an empty string where it should answer null. */
class EmptyStringCsrfTokenSource implements CsrfTokenSource {
  constructor(private readonly token: string | null) {}

  loadCsrfToken(): string | null {
    return this.token ?? "";
  }
}

/** Answers its token once, then forgets it. */
class ForgetfulCsrfTokenSource implements CsrfTokenSource {
  private calls = 0;

  constructor(private readonly token: string | null) {}

  loadCsrfToken(): string | null {
    this.calls += 1;
    return this.calls === 1 ? this.token : null;
  }
}

describeCsrfTokenSourceContract("WrongCsrfTokenSource", (token) => new WrongCsrfTokenSource(token));
describeCsrfTokenSourceContract("EmptyStringCsrfTokenSource", (token) => new EmptyStringCsrfTokenSource(token));
describeCsrfTokenSourceContract("ForgetfulCsrfTokenSource", (token) => new ForgetfulCsrfTokenSource(token));
