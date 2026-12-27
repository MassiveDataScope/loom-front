import { ApiError, type SessionAccount } from "../../../src/core";

/** The server behind the gateway adapters: one person signed in or not, reachable or not. */
export class FakeSessionServer {
  account: SessionAccount | null;
  isReachable = true;
  /** The tokens it has issued and still accepts, each with whose it is. */
  readonly tokens = new Map<string, SessionAccount>();
  private issued = 0;
  private signIns = 0;

  constructor(account: SessionAccount | null) {
    this.account = account;
  }

  /** Someone signs in, which starts a new session even for the same person. */
  signIn(account: SessionAccount): void {
    this.account = account;
    this.signIns++;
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

  /** The CSRF value of the session in force, as its script-readable cookie holds it. */
  get csrfToken(): string | null {
    return this.account && `csrf-${this.account.id}-${this.signIns}`;
  }

  /** A cookie sign-out: refused at the door unless the header names the session of the cookie. */
  signOut(csrfToken: string | null): void {
    this.reach();
    if (csrfToken !== this.csrfToken) throw ApiError.fromLoomBody(403, { detail: { code: "csrf_rejected" } });
    this.end();
  }

  /** A bearer sign-out: ends the session of whoever the token is, and no other. */
  revoke(token: string | null): void {
    this.reach();
    const owner = token === null ? undefined : this.tokens.get(token);
    if (owner && owner.id === this.account?.id) this.account = null;
    for (const [issued, account] of this.tokens) if (account.id === owner?.id) this.tokens.delete(issued);
  }

  reach(): void {
    if (!this.isReachable) throw ApiError.fromNetworkFailure(new TypeError("fetch failed"));
  }
}
