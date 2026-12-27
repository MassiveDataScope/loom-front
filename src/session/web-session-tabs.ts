import { ANNOUNCED_END_REASONS, type SessionChange, type SessionTabs } from "./session-tabs.js";

export interface WebSessionTabsOptions {
  /** Names the product: tabs of the same origin with the same name share the session's changes and turns. */
  readonly name: string;
}

/**
 * `SessionTabs` over `BroadcastChannel` and Web Locks, both optional: without them, or where the page is not
 * allowed to use them, each tab goes on alone and nothing throws.
 */
export class WebSessionTabs implements SessionTabs {
  private readonly scope: string;
  private readonly channel: BroadcastChannel | null;
  private readonly listeners = new Set<(change: SessionChange) => void>();

  constructor({ name }: WebSessionTabsOptions) {
    this.scope = `loom-session:${name}`;
    this.channel = this.openChannel();
  }

  announce(change: SessionChange): void {
    try {
      this.channel?.postMessage(WebSessionTabs.read(change));
    } catch {
      // The other tabs find out on their next request.
    }
  }

  onChange(listener: (change: SessionChange) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async takeTurn<T>(task: () => Promise<T>): Promise<T> {
    let isRunning = false;
    try {
      const locks = globalThis.navigator?.locks;
      if (locks) {
        return await locks.request(this.scope, () => {
          isRunning = true;
          return task();
        });
      }
    } catch (error) {
      // A failure of the task is its own; only a lock refused before it started leaves it still to run.
      if (isRunning) throw error;
    }
    return task();
  }

  private openChannel(): BroadcastChannel | null {
    try {
      const channel = new BroadcastChannel(this.scope);
      channel.onmessage = ({ data }) => this.receive(data);
      return channel;
    } catch {
      return null;
    }
  }

  private receive(data: unknown): void {
    const change = WebSessionTabs.read(data);
    if (!change) return;
    for (const listener of [...this.listeners]) {
      try {
        listener(change);
      } catch (error) {
        globalThis.reportError?.(error);
      }
    }
  }

  /** The change a message carries, rebuilt from the closed vocabulary alone; `null` for anything else. */
  private static read(data: unknown): SessionChange | null {
    const { kind, reason } = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    if (kind === "started") return { kind };
    const known = ANNOUNCED_END_REASONS.find((candidate) => candidate === reason);
    return kind === "ended" && known ? { kind, reason: known } : null;
  }
}
