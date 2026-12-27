import { SignInFailure } from "../../../src/core";
import { CookieCsrfTokenSource, LoomClient } from "../../../src/http";
import { CookieSessionGateway, Session, TokenSessionGateway, WebSessionTabs } from "../../../src/session";

interface Item {
  get: { parameters: { path?: never }; responses: { 200: { content: { "application/json": object } } } };
  post: {
    parameters: { path?: never };
    requestBody: { content: { "application/json": object } };
    responses: { 200: { content: { "application/json": object } } };
  };
}
type Paths = Record<"/session" | "/token" | "/login" | "/logout" | "/orders", Item>;

/** The page a product would compose, in cookie mode unless the address ends in `#token`. */
class Product {
  private readonly csrf = { source: new CookieCsrfTokenSource() };
  /** The client without a session: signing in, renewing and signing out go through it. */
  private readonly plain = new LoomClient<Paths>({ baseUrl: "/api", csrf: this.csrf });
  /** Without a CSRF source: signing out sends the value it is handed, never the live cookie's. */
  private readonly bare = new LoomClient<Paths>({ baseUrl: "/api" });
  private readonly session: Session;
  private readonly client: LoomClient<Paths>;

  constructor(mode: string) {
    const tabs = new WebSessionTabs({ name: "e2e" });
    if (mode === "#token") {
      const gateway: TokenSessionGateway = new TokenSessionGateway({
        requestToken: async (signal) => {
          const { data } = await this.plain.api.POST("/token", { body: {}, signal });
          return (data as { token: string }).token;
        },
        loadAccount: async (token, signal) => {
          const headers = { Authorization: `Bearer ${token}` };
          const { data } = await this.plain.api.GET("/session", { headers, signal });
          return data as { id: string; name: string; roles: string[] };
        },
        signOut: async (token) => {
          await this.plain.api.POST("/logout", { body: {}, headers: { Authorization: `Bearer ${token}` } });
        },
      });
      this.session = new Session({ gateway, tabs });
      this.client = new LoomClient<Paths>({ baseUrl: "/api", session: this.session, tokenSource: gateway });
    } else {
      const gateway: CookieSessionGateway = new CookieSessionGateway(
        {
          loadAccount: async (signal) => {
            const { data } = await this.plain.api.GET("/session", { signal });
            return data as { id: string; name: string; roles: string[] };
          },
          signOut: async (csrfToken) => {
            const headers: Record<string, string> = csrfToken ? { "X-CSRF-Token": csrfToken } : {};
            await this.bare.api.POST("/logout", { body: {}, headers });
          },
        },
        this.csrf.source,
      );
      this.session = new Session({ gateway, tabs });
      this.client = new LoomClient<Paths>({ baseUrl: "/api", session: this.session, csrf: { source: gateway } });
    }
  }

  async run(): Promise<void> {
    this.session.subscribe(() => this.showSession());
    this.element("sign-in").addEventListener("submit", (event) => {
      event.preventDefault();
      void this.signIn();
    });
    this.element("load").addEventListener("click", () => void this.loadTen());
    this.element("order").addEventListener("click", () => void this.order());
    this.element("read").addEventListener("click", () => void this.showResults([this.client.api.GET("/orders")]));
    this.element("sign-out").addEventListener("click", () => void this.session.signOut());
    await this.session.start();
  }

  private async signIn(): Promise<void> {
    const field = this.element("password") as HTMLInputElement;
    const password = field.value;
    field.value = "";
    try {
      await this.plain.api.POST("/login", { body: { password } });
    } catch (error) {
      this.element("failure").textContent = SignInFailure.from(error).kind;
      return;
    }
    this.element("failure").textContent = "";
    await this.session.start();
  }

  /** Half reads, half commands, all at once. */
  private loadTen(): Promise<void> {
    const calls = Array.from({ length: 10 }, (_, index) =>
      index % 2 ? this.client.api.POST("/orders", { body: { index } }) : this.client.api.GET("/orders"),
    );
    return this.showResults(calls);
  }

  private order(): Promise<void> {
    return this.showResults([this.client.api.POST("/orders", { body: {} })]);
  }

  private async showResults(calls: readonly Promise<unknown>[]): Promise<void> {
    this.element("requests").textContent = "";
    const results = await Promise.allSettled(calls);
    const failed = results.filter((result) => result.status === "rejected");
    const codes = [...new Set(failed.map((result) => (result.reason as { code?: string }).code))].join(" ");
    this.element("requests").textContent =
      `${results.length - failed.length} ok, ${failed.length} failed ${codes}`.trim();
  }

  private showSession(): void {
    const { state, endReason, signOutState, account } = this.session.getSnapshot();
    const shown = [state, account?.name ?? "", state === "ended" ? endReason : "", signOutState];
    this.element("session").textContent = shown.filter((part) => part && part !== "none").join(" ");
  }

  private element(id: string): HTMLElement {
    return document.getElementById(id)!;
  }
}

void new Product(location.hash).run();
