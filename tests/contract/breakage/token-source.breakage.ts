import type { TokenSource } from "../../../src/core";
import { describeTokenSourceContract } from "../../../src/testing/vitest";

/** Answers some other token than the one it holds. */
class WrongTokenSource implements TokenSource {
  constructor(private readonly token: string | null) {}

  async loadToken(): Promise<string | null> {
    return this.token === null ? null : `${this.token}-other`;
  }
}

/** Answers an empty string where it should answer null. */
class EmptyStringTokenSource implements TokenSource {
  constructor(private readonly token: string | null) {}

  async loadToken(): Promise<string | null> {
    return this.token ?? "";
  }
}

/** Answers its token once, then forgets it. */
class ForgetfulTokenSource implements TokenSource {
  private calls = 0;

  constructor(private readonly token: string | null) {}

  async loadToken(): Promise<string | null> {
    this.calls += 1;
    return this.calls === 1 ? this.token : null;
  }
}

describeTokenSourceContract("WrongTokenSource", (token) => new WrongTokenSource(token));
describeTokenSourceContract("EmptyStringTokenSource", (token) => new EmptyStringTokenSource(token));
describeTokenSourceContract("ForgetfulTokenSource", (token) => new ForgetfulTokenSource(token));
