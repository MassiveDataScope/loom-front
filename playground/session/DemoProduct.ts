import { ApiError, SignInFailure } from "../../src/core";
import { LoomClient } from "../../src/http";
import {
  CookieSessionGateway,
  Session,
  SessionExpiry,
  TokenSessionGateway,
  WebPersonActivity,
  WebSessionTabs,
  type SessionClock,
  type SessionTime,
} from "../../src/session";
import { DetachableTabs } from "./DetachableTabs";
import { SimulatedServer, type DemoOrder, type GoogleChoice, type ServerRequest } from "./SimulatedServer";

export const SESSION_MODES = ["Cookie", "Token"] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

const BASE_URL = "/api";
const TABS_NAME = "playground-session";

/** The warning's numbers: the real defaults, or ones short enough to watch. */
const SHORT_TIMES = { warnSeconds: 60, extendEverySeconds: 5 };

interface Get<Body> {
  parameters: { path?: never };
  responses: { 200: { content: { "application/json": Body } } };
}
interface Post<Sent, Body> extends Get<Body> {
  requestBody: { content: { "application/json": Sent } };
}
interface DemoPaths {
  "/auth/password": { post: Post<{ email: string; password: string }, object> };
  "/provider/sign-in": { post: Post<{ email: string; password: string }, object> };
  "/provider/token": { post: Post<object, { accessToken: string }> };
  "/provider/logout": { post: Post<object, object> };
  "/auth/logout": { post: Post<object, object> };
  "/auth/session": { get: Get<{ id: string; name: string; roles: string[] }> };
  "/auth/session/time": { get: Get<SessionTime> };
  "/auth/session/extend": { post: Post<object, SessionTime> };
  "/orders": { get: Get<DemoOrder[]>; post: Post<{ note: string }, DemoOrder[]> };
}

/** What a command of the data panel caused at the server. */
export interface CommandReport {
  readonly command: "GET /orders" | "POST /orders";
  /** What was written, for a save. */
  readonly note?: string;
  /** Every time it reached the server, in order. */
  readonly attempts: readonly ServerRequest[];
}

export interface DemoSnapshot {
  /** Whether the simulated Google stands in place of the product. */
  readonly isAtGoogle: boolean;
  readonly signInFailure: SignInFailure | null;
  readonly orders: readonly DemoOrder[];
  readonly report: CommandReport | null;
  /** The refusal or failure of the latest command. */
  readonly problem: ApiError | null;
  /** `null` until connected. */
  readonly expiry: SessionExpiry | null;
}

/**
 * One product over one kind of session: the library's pieces wired as the session guide says, against the simulated
 * server. Its methods are what the person does on the product's screens, or what is done to them elsewhere.
 */
export class DemoProduct {
  readonly server = new SimulatedServer();
  readonly session: Session;
  private readonly tabs = new DetachableTabs(new WebSessionTabs({ name: TABS_NAME }));
  /** Stands for the other tab, which tells this one that somebody signed in. */
  private readonly otherTab = new WebSessionTabs({ name: TABS_NAME });
  /** Without `session`: signing in, reading the account and signing out go through it. */
  private readonly plain = new LoomClient<DemoPaths>({ baseUrl: BASE_URL, fetch: this.server.handle });
  private readonly client: LoomClient<DemoPaths>;
  private readonly activity = new WebPersonActivity();
  private isShort = false;
  private isStarted = false;
  private shownSession: AbortSignal | null = null;
  private snapshot: DemoSnapshot = {
    isAtGoogle: false,
    signInFailure: null,
    orders: [],
    report: null,
    problem: null,
    expiry: null,
  };
  private readonly listeners = new Set<() => void>();

  constructor(readonly mode: SessionMode) {
    const shared = { baseUrl: BASE_URL, fetch: this.server.handle };
    if (mode === "Cookie") {
      const gateway = this.cookieGateway();
      this.session = new Session({ gateway, tabs: this.tabs });
      this.client = new LoomClient<DemoPaths>({ ...shared, session: this.session, csrf: { source: gateway } });
    } else {
      const gateway = this.tokenGateway();
      this.session = new Session({ gateway, tabs: this.tabs });
      this.client = new LoomClient<DemoPaths>({ ...shared, session: this.session, tokenSource: gateway });
    }
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): DemoSnapshot {
    return this.snapshot;
  }

  /** Puts the product on the page. @returns The function that takes it off. */
  connect(): () => void {
    let isConnected = true;
    const detach = this.tabs.attach();
    const leave = this.session.subscribe(() => this.follow());
    this.watchExpiry();
    // Later, so that StrictMode's first mount, undone at once, asks the server nothing.
    queueMicrotask(() => {
      if (!isConnected || this.isStarted) return;
      this.isStarted = true;
      void this.session.start().catch((error: unknown) => this.show({ signInFailure: SignInFailure.from(error) }));
    });
    return () => {
      isConnected = false;
      detach();
      leave();
      this.snapshot.expiry?.dispose();
    };
  }

  async signIn(email: string, password: string): Promise<void> {
    const route = this.mode === "Cookie" ? "/auth/password" : "/provider/sign-in";
    try {
      await this.plain.api.POST(route, { body: { email, password } });
      // A new session has the server's usual times again.
      if (this.isShort) this.watchExpiry(false);
      await this.session.start();
      this.show({ signInFailure: null });
    } catch (error) {
      this.show({ signInFailure: SignInFailure.from(error) });
    }
  }

  /** In a product this is a plain link: the page leaves, and comes back through the server. */
  goToGoogle(): void {
    this.show({ isAtGoogle: true, signInFailure: null });
  }

  async comeBackFromGoogle(choice: GoogleChoice): Promise<void> {
    const failure = SignInFailure.fromRedirect(this.server.comeBackFromGoogle(choice));
    this.show({ isAtGoogle: false });
    if (failure) {
      // Once the screen is back, so that the failure is announced in it.
      setTimeout(() => this.show({ signInFailure: failure }));
      return;
    }
    if (this.isShort) this.watchExpiry(false);
    try {
      await this.session.start();
    } catch (error) {
      this.show({ signInFailure: SignInFailure.from(error) });
    }
  }

  signOut(): void {
    void this.session.signOut();
  }

  async refresh(): Promise<void> {
    await this.run({ command: "GET /orders" }, async () => (await this.client.api.GET("/orders")).data);
  }

  async save(note: string): Promise<void> {
    await this.run(
      { command: "POST /orders", note },
      async () => (await this.client.api.POST("/orders", { body: { note } })).data,
    );
  }

  /** Puts the refusal or failure of the latest command away. */
  goBack(): void {
    this.show({ problem: null });
  }

  expireCredential(): void {
    this.server.expireCredential(this.mode === "Cookie" ? "cookie" : "token");
    void this.refresh();
  }

  refuseRenewal(): void {
    this.server.refuseRenewal();
    void this.refresh();
  }

  removeSavePermission(): void {
    this.server.removeSavePermission();
    void this.save("Saved without permission");
  }

  signOutWhileServerFails(): void {
    this.server.failNextSignOut();
    this.signOut();
  }

  signInElsewhere(): void {
    this.server.signInAnother();
    this.otherTab.announce({ kind: "started" });
  }

  shortenIdleTime(): void {
    this.server.shortenIdleTime();
    this.watchExpiry(true);
  }

  shortenMaximumLength(): void {
    this.server.shortenMaximumLength();
    this.watchExpiry(true);
  }

  private cookieGateway(): CookieSessionGateway {
    return new CookieSessionGateway(
      {
        loadAccount: async (signal) => (await this.plain.api.GET("/auth/session", { signal })).data ?? null,
        signOut: async (csrfToken) => {
          const headers: Record<string, string> = csrfToken ? { "X-CSRF-Token": csrfToken } : {};
          await this.plain.api.POST("/auth/logout", { headers, body: {} });
        },
      },
      this.server,
    );
  }

  private tokenGateway(): TokenSessionGateway {
    return new TokenSessionGateway({
      requestToken: async (signal) =>
        (await this.plain.api.POST("/provider/token", { body: {}, signal })).data?.accessToken ?? null,
      loadAccount: async (token, signal) => {
        const headers = { Authorization: `Bearer ${token}` };
        return (await this.plain.api.GET("/auth/session", { headers, signal })).data ?? null;
      },
      signOut: async () => {
        await this.plain.api.POST("/provider/logout", { body: {} });
      },
    });
  }

  private clock(): SessionClock {
    return {
      loadTime: (signal) =>
        DemoProduct.timeOrNone(async () => (await this.client.api.GET("/auth/session/time", { signal })).data),
      extend: (signal) =>
        DemoProduct.timeOrNone(
          async () => (await this.client.api.POST("/auth/session/extend", { body: {}, signal })).data,
        ),
    };
  }

  private static async timeOrNone(call: () => Promise<SessionTime | undefined>): Promise<SessionTime | null> {
    try {
      return (await call()) ?? null;
    } catch (error) {
      if (error instanceof ApiError && (error.isSessionRefusal || error.code === "session_ended")) return null;
      throw error;
    }
  }

  /** A new watch reads the time at once, which is how the screen learns that it was shortened. */
  private watchExpiry(isShort = this.isShort): void {
    this.isShort = isShort;
    this.snapshot.expiry?.dispose();
    const expiry = new SessionExpiry({
      session: this.session,
      clock: this.clock(),
      activity: this.activity,
      ...(isShort && SHORT_TIMES),
    });
    this.show({ expiry });
  }

  /** Each session starts with an empty screen and reads its own data. */
  private follow(): void {
    const { account } = this.session.getSnapshot();
    const { signal } = this.session;
    if (!account || signal.aborted || signal === this.shownSession) return;
    this.shownSession = signal;
    this.show({ orders: [], report: null, problem: null, signInFailure: null });
    void this.refresh();
  }

  private async run(
    command: Omit<CommandReport, "attempts">,
    send: () => Promise<DemoOrder[] | undefined>,
  ): Promise<void> {
    const session = this.session.signal;
    const before = this.server.history.length;
    const [method, path] = command.command.split(" ");
    let orders = this.snapshot.orders;
    let problem: ApiError | null = null;
    try {
      orders = (await send()) ?? orders;
    } catch (error) {
      problem = ApiError.from(error, "request_failed");
    }
    // What a session asked says nothing to the next one.
    if (session.aborted) return;
    const attempts = this.server.history.slice(before).filter((sent) => sent.method === method && sent.path === path);
    this.show({ orders, problem, report: { ...command, attempts } });
  }

  private show(change: Partial<DemoSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }
}
