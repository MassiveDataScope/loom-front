import type { SessionAccount } from "../../src/core";

export const DEMO_PASSWORD = "open-sesame";
export const DEMO_EMAIL = "ana@example.com";
/** The permission the server asks of whoever saves an order. */
export const SAVE_PERMISSION = "orders:write";

const LATENCY_MS = 120;
const IDLE_SECONDS = 30 * 60;
const MAX_SECONDS = 8 * 60 * 60;
/** What is left after shortening: the demo warns a minute before closing, so ten seconds from then. */
export const SHORT_SECONDS = 70;
const SHOWN_REQUESTS = 8;

interface DemoUser {
  readonly account: SessionAccount;
  readonly permissions: readonly string[];
}

const ANA: DemoUser = {
  account: { id: "u-ana", name: "Ana Ruiz", roles: ["analyst", "orders-editor"] },
  permissions: [SAVE_PERMISSION],
};
/** What can happen at the simulated Google. */
export const GOOGLE_CHOICES = [
  "Ana Ruiz",
  "Marco Díaz",
  "An account without access",
  "Google does not answer",
  "Cancel",
] as const;
export type GoogleChoice = (typeof GOOGLE_CHOICES)[number];

const MARCO: DemoUser = { account: { id: "u-marco", name: "Marco Díaz", roles: ["viewer"] }, permissions: [] };

export interface DemoOrder {
  readonly id: string;
  readonly customer: string;
  readonly total: string;
  readonly note: string;
}

const ORDERS: readonly DemoOrder[] = [
  { id: "A-1001", customer: "Northwind Traders", total: "1,240.00", note: "" },
  { id: "A-1002", customer: "Contoso", total: "318.50", note: "" },
  { id: "A-1003", customer: "Fabrikam", total: "2,076.90", note: "" },
];

/** One request the server received, and what it answered. */
export interface ServerRequest {
  readonly number: number;
  readonly method: string;
  readonly path: string;
  readonly status: number;
  /** The code of a refusal, which the server says and the screens keep to themselves. */
  readonly code?: string;
}

/** What the server's side of the page shows. */
export interface ServerSnapshot {
  readonly count: number;
  /** The latest requests, the newest first. */
  readonly recent: readonly ServerRequest[];
  /** `null` while nobody is signed in. */
  readonly time: { readonly idleSeconds: number; readonly maxSeconds: number } | null;
}

/** A session as the server, or the identity provider, keeps it. */
class Visit {
  permissions: Set<string>;
  accessToken: string | null = null;
  usedAt = Date.now();
  readonly startedAt = Date.now();
  idleSeconds = IDLE_SECONDS;
  maxSeconds = MAX_SECONDS;

  constructor(
    readonly user: DemoUser,
    readonly csrfToken: string,
  ) {
    this.permissions = new Set(user.permissions);
  }

  timeLeft(): { idleSeconds: number; maxSeconds: number } {
    const now = Date.now();
    return {
      idleSeconds: Math.ceil(this.idleSeconds - (now - this.usedAt) / 1000),
      maxSeconds: Math.ceil(this.maxSeconds - (now - this.startedAt) / 1000),
    };
  }

  get isOver(): boolean {
    const { idleSeconds, maxSeconds } = this.timeLeft();
    return idleSeconds <= 0 || maxSeconds <= 0;
  }
}

class Refusal {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: Readonly<Record<string, unknown>> = {},
    readonly headers: Readonly<Record<string, string>> = {},
  ) {}

  /** A 401 that says the credential itself was refused, so nothing ran. */
  static credential(): Refusal {
    return new Refusal(401, "unauthorized", {}, { "WWW-Authenticate": 'Bearer error="invalid_token"' });
  }
}

/**
 * The server and identity provider of the demo, in the page: nothing goes over the network. It answers the
 * `Request`s of the real `LoomClient`, and its own methods are what a person cannot do from a product's screens.
 * The session cookie is the server's `visit`; the CSRF cookie, which scripts read, is `loadCsrfToken`.
 */
export class SimulatedServer {
  private visit: Visit | null = null;
  private orders = ORDERS;
  private refusesRenewal = false;
  private failsSignOut = false;
  private issued = 0;
  private requests = 0;
  private recent: readonly ServerRequest[] = [];
  private snapshot: ServerSnapshot = { count: 0, recent: [], time: null };
  private readonly listeners = new Set<() => void>();

  /** Every request received, for who wants to tell what one command caused. */
  readonly history: ServerRequest[] = [];

  constructor() {
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): ServerSnapshot {
    return this.snapshot;
  }

  /** The value of the CSRF cookie, as script would read it. */
  loadCsrfToken(): string | null {
    return this.visit?.csrfToken ?? null;
  }

  readonly handle = async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const path = pathname.replace(/^\/api/, "");
    const body = request.method === "POST" ? await request.text() : "";
    let answer: unknown;
    try {
      answer = this.route(request, path, body ? (JSON.parse(body) as Record<string, string>) : {});
    } catch (error) {
      if (!(error instanceof Refusal)) throw error;
      answer = error;
    }
    const refusal = answer instanceof Refusal ? answer : null;
    this.record({ method: request.method, path, status: refusal?.status ?? 200, code: refusal?.code });
    await new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
    request.signal.throwIfAborted();
    if (!refusal) return Response.json(answer);
    const { status, code, detail, headers } = refusal;
    const error = { code, message: code, trace_id: `demo-${this.history.length}`, ...detail };
    return Response.json({ detail: error }, { status, headers: { ...headers } });
  };

  /** Ends the access token in token mode, and in cookie mode the whole session: a cookie renews nothing. */
  expireCredential(mode: "token" | "cookie"): void {
    if (mode === "cookie") this.visit = null;
    else if (this.visit) this.visit.accessToken = null;
    this.publish();
  }

  refuseRenewal(): void {
    this.refusesRenewal = true;
    this.expireCredential("token");
  }

  removeSavePermission(): void {
    this.visit?.permissions.delete(SAVE_PERMISSION);
  }

  failNextSignOut(): void {
    this.failsSignOut = true;
  }

  /** The other account signs in with the same browser, which ends the session in use and its credential. */
  signInAnother(): void {
    this.open(this.visit?.user === MARCO ? ANA : MARCO);
    this.publish();
  }

  /**
   * The way back from Google, which is a navigation and not a call of the page.
   *
   * @returns What the server writes in the address when nobody came in, or `null`.
   */
  comeBackFromGoogle(choice: GoogleChoice): "rejected" | "unavailable" | null {
    const user = [ANA, MARCO].find(({ account }) => account.name === choice);
    const isDown = choice === "Google does not answer";
    if (user) this.open(user);
    // The log says why; the address the person comes back to does not.
    const code = user ? undefined : isDown ? "provider_unavailable" : choice === "Cancel" ? "cancelled" : "no_access";
    this.record({ method: "GET", path: "/auth/callback", status: 303, code });
    if (user) return null;
    return isDown ? "unavailable" : "rejected";
  }

  shortenIdleTime(): void {
    if (!this.visit) return;
    this.visit.idleSeconds = SHORT_SECONDS;
    this.visit.usedAt = Date.now();
    this.publish();
  }

  shortenMaximumLength(): void {
    if (!this.visit) return;
    this.visit.maxSeconds = (Date.now() - this.visit.startedAt) / 1000 + SHORT_SECONDS;
    this.publish();
  }

  resetCount(): void {
    this.requests = 0;
    this.recent = [];
    this.publish();
  }

  /** The time left moves by itself: what shows it asks for it to be read again. */
  tick(): void {
    this.publish();
  }

  private route(request: Request, path: string, body: Readonly<Record<string, string>>): unknown {
    switch (`${request.method} ${path}`) {
      case "POST /auth/password":
      case "POST /provider/sign-in":
        return this.signIn(body.email ?? "", body.password ?? "");
      case "POST /provider/token":
        return this.issueToken();
      case "POST /auth/logout":
      case "POST /provider/logout":
        return this.signOut(request);
      case "GET /auth/session":
        return this.authenticated(request).user.account;
      case "GET /auth/session/time":
        return this.authenticated(request).timeLeft();
      case "POST /auth/session/extend": {
        const visit = this.authenticated(request);
        visit.usedAt = Date.now();
        return visit.timeLeft();
      }
      case "GET /orders":
        this.authenticated(request);
        return this.orders;
      case "POST /orders":
        return this.save(request, body.note ?? "");
      default:
        throw new Refusal(404, "not_found");
    }
  }

  private signIn(email: string, password: string): object {
    if (email === "busy@example.com") throw new Refusal(429, "rate_limited", {}, { "Retry-After": "90" });
    if (email === "down@example.com") throw new Refusal(503, "directory_unavailable");
    // Three causes, three codes: a careless server says which, and the screens must not.
    if (email === "locked@example.com") throw new Refusal(401, "account_locked");
    if (email !== DEMO_EMAIL) throw new Refusal(401, "unknown_account");
    if (password !== DEMO_PASSWORD) throw new Refusal(401, "wrong_password");
    this.open(ANA);
    return {};
  }

  private open(user: DemoUser): void {
    this.issued += 1;
    this.visit = new Visit(user, `csrf-${this.issued}`);
    this.orders = ORDERS;
    this.refusesRenewal = false;
  }

  private issueToken(): object {
    const visit = this.living();
    if (!visit || this.refusesRenewal) throw new Refusal(401, "login_required");
    this.issued += 1;
    visit.accessToken = `token-${this.issued}`;
    return { accessToken: visit.accessToken };
  }

  private signOut(request: Request): object {
    if (this.failsSignOut) {
      this.failsSignOut = false;
      throw new Refusal(503, "unavailable");
    }
    const csrf = request.headers.get("X-CSRF-Token");
    if (csrf !== null && this.visit && csrf !== this.visit.csrfToken) throw new Refusal(403, "csrf_rejected");
    this.visit = null;
    return {};
  }

  private save(request: Request, note: string): readonly DemoOrder[] {
    const visit = this.authenticated(request);
    if (!visit.permissions.has(SAVE_PERMISSION)) {
      throw new Refusal(403, "forbidden", { reason: "missing_permission", missing: [SAVE_PERMISSION] });
    }
    this.orders = this.orders.map((order, index) => (index === 0 ? { ...order, note } : order));
    return this.orders;
  }

  private living(): Visit | null {
    if (this.visit?.isOver) this.visit = null;
    return this.visit;
  }

  private authenticated(request: Request): Visit {
    const visit = this.living();
    const bearer = request.headers.get("Authorization");
    const csrf = request.headers.get("X-CSRF-Token");
    if (!visit || (bearer !== null && bearer !== `Bearer ${visit.accessToken}`)) throw Refusal.credential();
    // Without a bearer it is the cookie that speaks, and a change then needs its CSRF value.
    if (bearer === null && request.method === "POST" && csrf !== visit.csrfToken) {
      throw new Refusal(403, "csrf_rejected");
    }
    return visit;
  }

  private record(request: Omit<ServerRequest, "number">): void {
    this.requests += 1;
    const numbered = { number: this.history.length + 1, ...request };
    this.history.push(numbered);
    this.recent = [numbered, ...this.recent].slice(0, SHOWN_REQUESTS);
    this.publish();
  }

  private publish(): void {
    const time = this.visit && !this.visit.isOver ? this.visit.timeLeft() : null;
    this.snapshot = { count: this.requests, recent: this.recent, time };
    for (const listener of this.listeners) listener();
  }
}
