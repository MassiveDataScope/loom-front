/** The reasons a session ends that other tabs are told of. */
export const ANNOUNCED_END_REASONS = ["expired", "signed_out"] as const;
export type AnnouncedEndReason = (typeof ANNOUNCED_END_REASONS)[number];

/** All that travels between tabs: that the session changed, never who or with what. */
export type SessionChange =
  { readonly kind: "started" } | { readonly kind: "ended"; readonly reason: AnnouncedEndReason };

/**
 * The other tabs of the same product.
 *
 * Contract:
 * - `announce` reaches the listeners of every other tab, never its own, and never throws.
 * - A listener that throws does not stop the others.
 * - `takeTurn` runs `task` once no other tab is running one, and gives the turn back however the task ends. Where
 *   tabs cannot be coordinated, it just runs it.
 */
export interface SessionTabs {
  announce(change: SessionChange): void;
  /** @returns The function that stops the calls. */
  onChange(listener: (change: SessionChange) => void): () => void;
  takeTurn<T>(task: () => Promise<T>): Promise<T>;
}

/** A tab with no others to tell or to wait for. */
export class SoloTab implements SessionTabs {
  announce(): void {}

  onChange(): () => void {
    return () => undefined;
  }

  takeTurn<T>(task: () => Promise<T>): Promise<T> {
    return task();
  }
}
