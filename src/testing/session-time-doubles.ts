import type { PersonActivity, SessionClock, SessionTime } from "../session/index.js";

export interface MemorySessionClockOptions {
  /** How long the session lasts without use: an hour unless given. */
  readonly idleSeconds?: number;
  /** How long it lasts at most: twelve hours unless given. */
  readonly maxSeconds?: number;
  /** Milliseconds; the wall clock unless given. */
  readonly now?: () => number;
}

/** In-memory `SessionClock`, which is also the server that counts: a session begins when it is made. */
export class MemorySessionClock implements SessionClock {
  /** How many times each operation was asked for. */
  loads = 0;
  extensions = 0;
  private readonly idleSeconds: number;
  private readonly maxSeconds: number;
  private readonly now: () => number;
  private startedAt = 0;
  private usedAt = 0;
  private isOver = false;
  private isReachable = true;

  constructor({ idleSeconds = 3600, maxSeconds = 43_200, now = Date.now }: MemorySessionClockOptions = {}) {
    this.idleSeconds = idleSeconds;
    this.maxSeconds = maxSeconds;
    this.now = now;
    this.restart();
  }

  /** The server ends the session. */
  end(): void {
    this.isOver = true;
  }

  /** A new session begins, as after signing in again. */
  restart(): void {
    this.startedAt = this.usedAt = this.now();
    this.isOver = false;
  }

  /** While unreachable, every operation rejects. */
  setReachable(isReachable: boolean): void {
    this.isReachable = isReachable;
  }

  async loadTime(signal: AbortSignal): Promise<SessionTime | null> {
    signal.throwIfAborted();
    this.loads++;
    this.reach();
    return this.time();
  }

  async extend(signal: AbortSignal): Promise<SessionTime | null> {
    signal.throwIfAborted();
    this.extensions++;
    this.reach();
    if (this.time()) this.usedAt = this.now();
    return this.time();
  }

  private reach(): void {
    if (!this.isReachable) throw new Error("The memory server cannot be reached");
  }

  private time(): SessionTime | null {
    const left = (seconds: number, since: number) => Math.ceil(seconds - (this.now() - since) / 1000);
    const idleSeconds = left(this.idleSeconds, this.usedAt);
    const maxSeconds = left(this.maxSeconds, this.startedAt);
    if (this.isOver || idleSeconds <= 0 || maxSeconds <= 0) this.isOver = true;
    return this.isOver ? null : { idleSeconds, maxSeconds };
  }
}

/** In-memory `PersonActivity`: a test plays the person. */
export class MemoryPersonActivity implements PersonActivity {
  isVisible = true;
  private readonly activity = new Set<() => void>();
  private readonly returns = new Set<() => void>();

  /** The person does something. */
  act(): void {
    this.tell(this.activity);
  }

  /** The person goes to another page. */
  hide(): void {
    this.isVisible = false;
  }

  /** The person comes back, or to a page that was never hidden gives it the focus. */
  show(): void {
    this.isVisible = true;
    this.tell(this.returns);
  }

  onActivity(listener: () => void): () => void {
    return this.join(this.activity, listener);
  }

  onReturn(listener: () => void): () => void {
    return this.join(this.returns, listener);
  }

  private join(listeners: Set<() => void>, listener: () => void): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }

  private tell(listeners: Set<() => void>): void {
    for (const listener of [...listeners]) {
      try {
        listener();
      } catch {
        // A failing listener must not stop the others.
      }
    }
  }
}
