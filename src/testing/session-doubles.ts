import type { SessionAccount } from "../core/index.js";
import type {
  CredentialComparison,
  RenewalOutcome,
  SessionChange,
  SessionGateway,
  SessionTabs,
} from "../session/index.js";

export interface MemorySessionGatewayOptions {
  /** Who is signed in from the start: nobody unless given. */
  readonly account?: SessionAccount | null;
}

/**
 * In-memory `SessionGateway`, which is also the server it talks to: a test signs people in and out of it. It holds
 * one credential, as one tab does: sessions that share an instance share it too.
 */
export class MemorySessionGateway implements SessionGateway {
  /** How many times each operation was asked for. */
  loads = 0;
  renewals = 0;
  signOuts = 0;
  protected account: SessionAccount | null;
  private isReachable = true;
  private openedId: string | null = null;

  constructor({ account = null }: MemorySessionGatewayOptions = {}) {
    this.account = account;
  }

  /** Who the server holds to be signed in now. */
  get signedIn(): SessionAccount | null {
    return this.account;
  }

  openCredential(accountId: string): void {
    this.openedId = accountId;
  }

  /** The double plays a browser cookie: a server-side end leaves it, another person's sign-in replaces it. */
  compareCredential(): CredentialComparison {
    if (this.openedId === null) return "unknown";
    return this.account && this.account.id !== this.openedId ? "other" : "same";
  }

  /** Someone signs in, another person included, or the account of who is signed in changes. */
  signIn(account: SessionAccount): void {
    this.account = account;
  }

  /** The server ends the session. */
  expire(): void {
    this.account = null;
  }

  /** While unreachable, every operation rejects. */
  setReachable(isReachable: boolean): void {
    this.isReachable = isReachable;
  }

  async loadAccount(signal: AbortSignal): Promise<SessionAccount | null> {
    this.loads++;
    this.reach(signal);
    return this.account;
  }

  async renew(signal: AbortSignal, accountId: string | null): Promise<RenewalOutcome> {
    this.renewals++;
    this.reach(signal);
    if (!this.account) return "ended";
    return accountId !== null && this.account.id !== accountId ? "replaced" : "renewed";
  }

  async signOut(): Promise<void> {
    this.signOuts++;
    this.reach();
    // As a server does: the session of another is not ended with this one's proof.
    if (this.account && this.openedId !== null && this.account.id !== this.openedId) {
      throw new Error("Another session's sign-out was refused");
    }
    this.account = null;
  }

  protected reach(signal?: AbortSignal): void {
    signal?.throwIfAborted();
    if (!this.isReachable) throw new Error("The memory server cannot be reached");
  }
}

/** What the tabs of one product share: each other, and the turn. */
class TabBus {
  readonly tabs: MemorySessionTabs[] = [];
  turn: Promise<unknown> = Promise.resolve();
}

/**
 * In-memory `SessionTabs`: one instance is one tab, and `join` opens another of the same product. A change arrives
 * later, as between real tabs.
 */
export class MemorySessionTabs implements SessionTabs {
  /** What this tab has announced, in order. */
  readonly announced: SessionChange[] = [];
  protected readonly listeners = new Set<(change: SessionChange) => void>();

  constructor(protected readonly bus = new TabBus()) {
    bus.tabs.push(this);
  }

  join(): MemorySessionTabs {
    const Tab = this.constructor as typeof MemorySessionTabs;
    return new Tab(this.bus);
  }

  announce(change: SessionChange): void {
    this.announced.push(change);
    for (const tab of this.bus.tabs) {
      if (tab !== this) queueMicrotask(() => tab.receive(change));
    }
  }

  onChange(listener: (change: SessionChange) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  takeTurn<T>(task: () => Promise<T>): Promise<T> {
    const result = this.bus.turn.then(task);
    this.bus.turn = result.catch(() => undefined);
    return result;
  }

  protected receive(change: SessionChange): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(change);
      } catch {
        // A failing listener must not stop the others.
      }
    }
  }
}
