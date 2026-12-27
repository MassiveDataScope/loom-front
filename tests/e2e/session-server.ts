import type { IncomingMessage, ServerResponse } from "node:http";

export const PASSWORD = "correct-horse-password";
export const WRONG_PASSWORD = "wrong-horse-password";
export const REFUSAL_DETAIL = "account-locked-detail";
export const OTHER_PASSWORD = "battery-staple-password";

interface Person {
  readonly id: string;
  readonly name: string;
  readonly roles: readonly string[];
}

const ADA: Person = { id: "u-1", name: "Ada", roles: ["admin"] };
const BOB: Person = { id: "u-2", name: "Bob", roles: [] };
const PEOPLE = new Map([
  [PASSWORD, ADA],
  [OTHER_PASSWORD, BOB],
]);
const CSRF = "csrf-e2e";

/**
 * The server behind the strict session page, in both modes. Its credentials all say `secret`, so that a test can
 * look for them anywhere they must not be. Each one is somebody's: signing in as another person signs nobody out,
 * and only replaces what the browser holds.
 */
export class SessionServer {
  /** How often a credential was renewed: an account read (cookie) or a token (token) after it had expired. */
  renewals = 0;
  /** The most renewals under way at once. */
  mostRenewalsAtOnce = 0;
  /** Whose each command received was, and whether it was applied. */
  readonly commands: { readonly by: string; readonly isApplied: boolean }[] = [];
  private renewing = 0;
  private readonly signedIn = new Map<string, Person>();
  /** Credentials of an earlier generation are expired. */
  private generation = 0;
  private hasExpired = false;

  reset(): void {
    this.renewals = 0;
    this.mostRenewalsAtOnce = 0;
    this.commands.length = 0;
    this.signedIn.clear();
    this.hasExpired = false;
  }

  /** The credential in use expires; the session behind it goes on. */
  expireCredential(): void {
    this.generation++;
    this.hasExpired = true;
  }

  endSession(): void {
    this.signedIn.clear();
    this.generation++;
  }

  readonly handle = (request: IncomingMessage, response: ServerResponse): boolean => {
    if (!request.url?.startsWith("/api/")) return false;
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => void this.answer(request, response, body));
    return true;
  };

  private async answer(request: IncomingMessage, response: ServerResponse, body: string): Promise<void> {
    const route = `${request.method} ${request.url}`;
    if (route === "POST /api/login") return this.signIn(response, body);
    if (request.method === "POST" && request.url !== "/api/token" && !this.hasCsrf(request)) {
      // A bearer request needs no CSRF token.
      if (!request.headers.authorization) return this.refuse(response, 403);
    }
    if (route === "POST /api/logout") {
      this.endSession();
      return this.send(response, {});
    }
    if (route === "POST /api/token") return this.issueToken(request, response);
    if (route === "GET /api/session") return this.readSession(request, response);
    const person = this.personOf(request);
    if (route === "POST /api/orders") this.recordCommand(request, Boolean(person));
    if (!person) return this.refuse(response, 401);
    this.send(response, { ok: true });
  }

  private signIn(response: ServerResponse, body: string): void {
    const { password } = JSON.parse(body) as { password: string };
    const person = PEOPLE.get(password);
    if (!person) return this.refuse(response, 401);
    this.signedIn.set(person.id, person);
    this.hasExpired = false;
    response.setHeader("set-cookie", [
      this.sessionCookie(person),
      `provider=secret-provider-${person.id}; HttpOnly; SameSite=Strict; Path=/`,
      `__Host-loom-csrf=${CSRF}; Secure; SameSite=Strict; Path=/`,
    ]);
    this.send(response, {});
  }

  /** In cookie mode reading the session is also what renews its credential. */
  private async readSession(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (request.headers.authorization) {
      const person = this.personOf(request);
      return person ? this.send(response, person) : this.refuse(response, 401);
    }
    const person = this.providerPerson(request);
    if (!person) return this.refuse(response, 401);
    if (this.hasExpired) await this.renewal();
    response.setHeader("set-cookie", this.sessionCookie(person));
    this.send(response, person);
  }

  private async issueToken(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const person = this.providerPerson(request);
    if (!person) return this.refuse(response, 401);
    if (this.hasExpired) await this.renewal();
    this.send(response, { token: `secret-token-${person.id}-${this.generation}` });
  }

  /** Slow enough for two renewals to overlap, were nothing to stop them. */
  private async renewal(): Promise<void> {
    this.renewals++;
    this.mostRenewalsAtOnce = Math.max(this.mostRenewalsAtOnce, ++this.renewing);
    await new Promise((resolve) => setTimeout(resolve, 150));
    this.renewing--;
  }

  /** Whose live credential the request carries, if it carries one. */
  private personOf(request: IncomingMessage): Person | undefined {
    const { authorization, cookie = "" } = request.headers;
    const carried = authorization ? [authorization] : cookie.split("; ");
    const kind = authorization ? "Bearer secret-token" : "session=secret-session";
    return [...this.signedIn.values()].find((person) => carried.includes(`${kind}-${person.id}-${this.generation}`));
  }

  /** Who the identity provider holds the browser to be: whoever signed in last. */
  private providerPerson(request: IncomingMessage): Person | undefined {
    const id = /provider=secret-provider-([\w-]+)/.exec(request.headers.cookie ?? "")?.[1];
    return id === undefined ? undefined : this.signedIn.get(id);
  }

  private recordCommand(request: IncomingMessage, isApplied: boolean): void {
    const { authorization = "", cookie = "" } = request.headers;
    const carried = authorization || /session=secret-session-[^;]+/.exec(cookie)?.[0];
    const by = [...PEOPLE.values()].find((person) => carried?.includes(`-${person.id}-`));
    this.commands.push({ by: by?.name ?? "nobody", isApplied });
  }

  private hasCsrf(request: IncomingMessage): boolean {
    return request.headers["x-csrf-token"] === CSRF;
  }

  private sessionCookie(person: Person): string {
    return `session=secret-session-${person.id}-${this.generation}; HttpOnly; SameSite=Strict; Path=/`;
  }

  private send(response: ServerResponse, body: object): void {
    response.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
    response.end(JSON.stringify(body));
  }

  private refuse(response: ServerResponse, status: number): void {
    response.writeHead(status, {
      "content-type": "application/json",
      "www-authenticate": `Bearer error="invalid_token", error_description="${REFUSAL_DETAIL}"`,
    });
    response.end(JSON.stringify({ detail: { code: REFUSAL_DETAIL, message: REFUSAL_DETAIL } }));
  }
}
