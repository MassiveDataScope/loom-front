import type { SessionChange, SessionTabs } from "../../src/session";

/**
 * `SessionTabs` that can stop listening. A page normally has one `Session` for its whole life; the demo builds one
 * per chosen mode, and the one left behind must not go on asking its server when another tab speaks.
 */
export class DetachableTabs implements SessionTabs {
  private readonly listeners = new Set<(change: SessionChange) => void>();

  constructor(private readonly tabs: SessionTabs) {}

  /** @returns The function that detaches again. */
  attach(): () => void {
    return this.tabs.onChange((change) => {
      for (const listener of this.listeners) listener(change);
    });
  }

  announce(change: SessionChange): void {
    this.tabs.announce(change);
  }

  onChange(listener: (change: SessionChange) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  takeTurn<T>(task: () => Promise<T>): Promise<T> {
    return this.tabs.takeTurn(task);
  }
}
