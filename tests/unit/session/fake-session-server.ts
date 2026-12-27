import { ApiError, type SessionAccount } from "../../../src/core";

/** The server behind the gateway adapters: one person signed in or not, reachable or not. */
export class FakeSessionServer {
  account: SessionAccount | null;
  isReachable = true;
  /** The tokens it has issued and still accepts, each with whose it is. */
  readonly tokens = new Map<string, SessionAccount>();
  private issued = 0;

  constructor(account: SessionAccount | null) {
    this.account = account;
  }

  end(): void {
    this.account = null;
    this.tokens.clear();
  }

  issueToken(): string | null {
    this.reach();
    if (!this.account) return null;
    const token = `secret-token-${++this.issued}`;
    this.tokens.set(token, this.account);
    return token;
  }

  /** Without a token it answers for the cookie: whoever signed in last. */
  accountFor(token?: string): SessionAccount {
    this.reach();
    const account = token === undefined ? this.account : this.tokens.get(token);
    if (!account) throw ApiError.fromLoomBody(401, undefined);
    return account;
  }

  signOut(): void {
    this.reach();
    this.end();
  }

  reach(): void {
    if (!this.isReachable) throw ApiError.fromNetworkFailure(new TypeError("fetch failed"));
  }
}
