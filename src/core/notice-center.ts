import { Notice, type NoticeInit } from "./notice.js";

export interface NoticeCenterOptions {
  /** How long a notice that expires by itself stays up when it asks for no duration of its own. */
  readonly defaultDurationMs?: number;
}

/** A notice on show. The revision tells one showing of an id from the next. */
export interface ShownNotice {
  readonly notice: Notice;
  readonly revision: number;
}

/** What a region draws. Immutable: a change makes a new snapshot. */
export interface NoticeSnapshot {
  readonly visible: readonly ShownNotice[];
  /** The claimant whose region shows the notices, or null while no region has claimed the centre. */
  readonly regionOwner: object | null;
}

const DEFAULT_NOTICE_DURATION_MS = 6000;

/**
 * The one owner of a queue of notices: the product raises and dismisses them, a region draws them.
 * It has no IO and needs no framework. `subscribe` and `getSnapshot` are bound, so they can be handed to
 * `useSyncExternalStore` as they are.
 *
 * - `notify` with an id that is on show updates that notice in its place, in a new revision. It never duplicates.
 * - `dismiss` and `clear` of what is not there do nothing.
 * - `getSnapshot` answers the same object while nothing changes.
 * - One region owns the centre at a time. A later claimant waits, and takes over when the owner releases.
 * - A notice with an empty title, an unknown tone or a duration that is not finite is refused with a `RangeError`,
 *   and the queue stays as it was.
 * - Subscribers are told after a notice is raised, updated, dismissed or cleared, and when the region changes hands.
 */
export class NoticeCenter {
  private readonly defaultDurationMs: number;
  private readonly listeners = new Set<() => void>();
  private readonly regionClaims: { readonly claimant: object }[] = [];
  private current: NoticeSnapshot = Object.freeze({ visible: Object.freeze([]), regionOwner: null });
  private issuedIds = 0;

  /** @throws RangeError when `defaultDurationMs` is not a finite number. */
  constructor({ defaultDurationMs = DEFAULT_NOTICE_DURATION_MS }: NoticeCenterOptions = {}) {
    this.defaultDurationMs = Notice.readableDurationMs(defaultDurationMs);
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  /** What is on show now, in order of arrival, and which region shows it. */
  getSnapshot(): NoticeSnapshot {
    return this.current;
  }

  /**
   * Raises a notice, or updates in its place the one on show under the same id.
   *
   * @returns The id of the notice: the one `init` brings, or a counted one (`notice-1`, `notice-2`, …) that is
   *   not on show.
   * @throws RangeError when the title is empty, the tone is unknown or the duration is not finite.
   */
  notify(init: NoticeInit): string {
    const countedId = this.nextCountedId();
    const notice = Notice.fromInit(init, init.id ?? `notice-${countedId}`, this.defaultDurationMs);
    if (init.id === undefined) this.issuedIds = countedId;
    const { visible } = this.current;
    const isOnShow = visible.some((shown) => shown.notice.id === notice.id);
    if (isOnShow) this.show(visible.map((shown) => (shown.notice.id === notice.id ? { notice, revision: shown.revision + 1 } : shown)));
    else this.show([...visible, { notice, revision: 1 }]);
    return notice.id;
  }

  /** Takes a notice away, whoever asks: the person closing it or the product withdrawing it. */
  dismiss(id: string): void {
    const kept = this.current.visible.filter((shown) => shown.notice.id !== id);
    if (kept.length < this.current.visible.length) this.show(kept);
  }

  /** Takes every notice away. */
  clear(): void {
    if (this.current.visible.length > 0) this.show([]);
  }

  /**
   * @param listener - Called after every change of the snapshot.
   * @returns The function that stops the calls.
   */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * Asks to be the region that shows this centre's notices. The first claimant owns it, and `regionOwner` in the
   * snapshot says so; a later one waits its turn and takes over when those before it have released.
   *
   * @param claimant - What stands for the region; the snapshot answers it back as `regionOwner`.
   * @returns The function that gives the claim up. Calling it again does nothing.
   */
  claimRegion(claimant: object): () => void {
    const claim = { claimant };
    this.regionClaims.push(claim);
    this.publishRegionOwner();
    return () => {
      const place = this.regionClaims.indexOf(claim);
      if (place === -1) return;
      this.regionClaims.splice(place, 1);
      this.publishRegionOwner();
    };
  }

  private nextCountedId(): number {
    let count = this.issuedIds + 1;
    while (this.current.visible.some((shown) => shown.notice.id === `notice-${count}`)) count += 1;
    return count;
  }

  private show(visible: readonly ShownNotice[]): void {
    this.publish({ visible: Object.freeze(visible.map((shown) => Object.freeze(shown))) });
  }

  private publishRegionOwner(): void {
    const regionOwner = this.regionClaims[0]?.claimant ?? null;
    if (regionOwner !== this.current.regionOwner) this.publish({ regionOwner });
  }

  private publish(change: Partial<NoticeSnapshot>): void {
    this.current = Object.freeze({ ...this.current, ...change });
    // A copy: a listener may subscribe or unsubscribe others while it is told.
    for (const listener of [...this.listeners]) listener();
  }
}
