import { Notice, type NoticeInit } from "./notice.js";

/** Why someone holds the time of the notices: the person is on them, or cannot see them. */
export const PAUSE_REASONS = ["pointer", "focus", "hidden", "modal"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];

export interface NoticeCenterOptions {
  /** How many notices are on show at once, an integer of 1 or more: 3 unless given. The rest wait their turn. */
  readonly maxVisible?: number;
  /** How long a notice that expires by itself stays up when it asks for no duration of its own. */
  readonly defaultDurationMs?: number;
  /** The clock expiry is measured with, in milliseconds. It must never go back: `performance.now` unless given. */
  readonly now?: () => number;
  /**
   * Calls back after a delay and answers the function that cancels the call: `setTimeout` and `clearTimeout`
   * unless given. The centre keeps one call pending at most, and a call that comes early or late does no harm.
   */
  readonly schedule?: (callback: () => void, delayMs: number) => () => void;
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
const DEFAULT_MAX_VISIBLE = 3;

/**
 * The one owner of a queue of notices: the product raises and dismisses them, a region draws them.
 * It has no IO and needs no framework. `subscribe` and `getSnapshot` are bound, so they can be handed to
 * `useSyncExternalStore` as they are.
 *
 * - `notify` with an id that is on show updates that notice in its place, in a new revision. It never duplicates,
 *   and a counted id never matches one on show or waiting.
 * - No more than `maxVisible` notices are on show. The rest wait, and come on show in order of arrival as others
 *   leave; raising the id of one that waits updates it where it waits.
 * - `dismiss` and `clear` of what is not there do nothing.
 * - `getSnapshot` answers the same object while nothing changes.
 * - One region owns the centre at a time. A later claimant waits, and takes over when the owner releases.
 * - A notice with an empty title, an unknown tone or a duration that is not finite is refused with a `RangeError`,
 *   and the queue stays as it was.
 * - A warning, an error or a notice with an action never expires. An info or success notice without one leaves
 *   when its `durationMs` has passed, never sooner than `MIN_NOTICE_DURATION_MS`, and raising its id again starts
 *   its time again. Time only counts while a region owns the centre and nobody pauses it. The centre drives the
 *   expiry itself with its `now` and `schedule`: nobody has to call it.
 * - A pause belongs to who put it: only that holder's `resume` lifts it, and time runs again when none is left.
 * - Subscribers are told when what is on show changes (a notice comes on show, is updated, is dismissed, is
 *   cleared or expires), when a holder takes or gives back a pause and when the region changes hands. A notice
 *   that only joins, changes or leaves those waiting changes nothing they can see, and they are not told.
 */
export class NoticeCenter {
  private readonly maxVisible: number;
  private readonly defaultDurationMs: number;
  private readonly now: () => number;
  private readonly schedule: (callback: () => void, delayMs: number) => () => void;
  private readonly listeners = new Set<() => void>();
  private readonly regionClaims: { readonly claimant: object }[] = [];
  private readonly pauseHolders = new Map<PauseReason, Set<object>>();
  private current: NoticeSnapshot = Object.freeze({ visible: Object.freeze([]), regionOwner: null });
  private waiting: readonly Notice[] = [];
  private issuedIds = 0;
  /** What is left to each notice on show that expires by itself, as of `timeSettledAt`. */
  private timeLeftMs: ReadonlyMap<ShownNotice, number> = new Map();
  private timeSettledAt: number;
  private cancelPendingExpiry: (() => void) | null = null;

  /** @throws RangeError when `maxVisible` is not an integer of 1 or more, or `defaultDurationMs` is not a finite number. */
  constructor({
    maxVisible = DEFAULT_MAX_VISIBLE,
    defaultDurationMs = DEFAULT_NOTICE_DURATION_MS,
    now = () => performance.now(),
    schedule = (callback, delayMs) => {
      const timer = setTimeout(callback, delayMs);
      return () => clearTimeout(timer);
    },
  }: NoticeCenterOptions = {}) {
    if (!Number.isInteger(maxVisible) || maxVisible < 1)
      throw new RangeError("A notice centre shows a whole number of notices, one at least.");
    this.maxVisible = maxVisible;
    this.defaultDurationMs = Notice.readableDurationMs(defaultDurationMs);
    this.now = now;
    this.schedule = schedule;
    this.timeSettledAt = now();
    this.expire = this.expire.bind(this);
    this.subscribe = this.subscribe.bind(this);
    this.getSnapshot = this.getSnapshot.bind(this);
  }

  /** What is on show now, in order of arrival, and which region shows it. */
  getSnapshot(): NoticeSnapshot {
    return this.current;
  }

  /**
   * Raises a notice, or updates in its place the one on show or waiting under the same id. A new notice waits
   * when as many as the centre shows are on show already.
   *
   * @returns The id of the notice: the one `init` brings, or a counted one (`notice-1`, `notice-2`, …) that is
   *   neither on show nor waiting.
   * @throws RangeError when the title is empty, the tone is unknown or the duration is not finite.
   */
  notify(init: NoticeInit): string {
    const countedId = init.id === undefined ? this.nextCountedId() : undefined;
    const notice = Notice.fromInit(init, init.id ?? `notice-${countedId}`, this.defaultDurationMs);
    if (countedId !== undefined) this.issuedIds = countedId;
    const { visible } = this.current;
    const isOnShow = visible.some((shown) => shown.notice.id === notice.id);
    const isWaiting = this.waiting.some((waiting) => waiting.id === notice.id);
    if (isOnShow)
      this.show(
        visible.map((shown) => (shown.notice.id === notice.id ? { notice, revision: shown.revision + 1 } : shown)),
      );
    else if (isWaiting) this.waiting = this.waiting.map((waiting) => (waiting.id === notice.id ? notice : waiting));
    else this.show(visible, [...this.waiting, notice]);
    return notice.id;
  }

  /** Takes a notice away, on show or waiting, whoever asks: the person closing it or the product withdrawing it. */
  dismiss(id: string): void {
    const { visible } = this.current;
    const kept = visible.filter((shown) => shown.notice.id !== id);
    this.show(
      kept.length < visible.length ? kept : visible,
      this.waiting.filter((waiting) => waiting.id !== id),
    );
  }

  /** Takes every notice away, those waiting too. */
  clear(): void {
    this.show(this.current.visible.length > 0 ? [] : this.current.visible, []);
  }

  /**
   * Holds the time of every notice for a reason, until the same holder takes that reason back with `resume`.
   * A notice keeps the time it had left. A holder's pauses for one reason do not add up: pausing twice is undone
   * by one `resume`.
   *
   * @param holder - Who pauses, so that nobody else lifts the pause: a region passes its claimant.
   */
  pause(reason: PauseReason, holder: object): void {
    const holders = this.pauseHolders.get(reason) ?? new Set<object>();
    if (!holders.has(holder)) this.change(() => this.pauseHolders.set(reason, holders.add(holder)));
  }

  /**
   * Takes back the pause a holder put for a reason, and does nothing when it holds none. Time runs again once
   * nobody holds any and a region owns the centre.
   */
  resume(reason: PauseReason, holder: object): void {
    const holders = this.pauseHolders.get(reason);
    if (!holders?.has(holder)) return;
    this.change(() => {
      holders.delete(holder);
      if (holders.size === 0) this.pauseHolders.delete(reason);
    });
  }

  /**
   * @param listener - Called after every change of the snapshot or of who pauses and why.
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
    const queuedIds = new Set([
      ...this.current.visible.map((shown) => shown.notice.id),
      ...this.waiting.map((waiting) => waiting.id),
    ]);
    while (queuedIds.has(`notice-${count}`)) count += 1;
    return count;
  }

  /**
   * Puts on show the notices that stay and, while there is room, those that have waited longest. A notice that
   * comes on show or is updated is a new `ShownNotice`, so its time starts whole; one that stays keeps what it
   * had left.
   *
   * @param kept - The notices that stay on show: the snapshot's own list when none of them changes.
   */
  private show(kept: readonly ShownNotice[], waiting: readonly Notice[] = this.waiting): void {
    const room = Math.max(0, this.maxVisible - kept.length);
    const promoted = waiting.slice(0, room).map((notice) => ({ notice, revision: 1 }));
    this.waiting = waiting.slice(promoted.length);
    if (kept === this.current.visible && promoted.length === 0) return;
    const visible = [...kept, ...promoted];
    this.change(() => {
      const expiring = visible.filter((shown) => shown.notice.isAutoExpiring);
      this.timeLeftMs = new Map(
        expiring.map((shown) => [shown, this.timeLeftMs.get(shown) ?? shown.notice.durationMs]),
      );
      this.publish({ visible: Object.freeze(visible.map((shown) => Object.freeze(shown))) });
    });
  }

  private publishRegionOwner(): void {
    const regionOwner = this.regionClaims[0]?.claimant ?? null;
    if (regionOwner !== this.current.regionOwner) this.change(() => this.publish({ regionOwner }));
  }

  private publish(change: Partial<NoticeSnapshot>): void {
    this.current = Object.freeze({ ...this.current, ...change });
  }

  /** Every change goes through here: the time that has passed is charged before it, and the expiry set again after. */
  private change(apply: () => void): void {
    this.settleTime();
    apply();
    this.scheduleNextExpiry();
    // A copy: a listener may subscribe or unsubscribe others while it is told.
    const listenersNow = [...this.listeners];
    for (const listener of listenersNow) listener();
  }

  /** Wakes up to take away what has expired. It reads the clock again, so coming early or late does no harm. */
  private expire(): void {
    this.settleTime();
    const { visible } = this.current;
    const kept = visible.filter((shown) => (this.timeLeftMs.get(shown) ?? Number.POSITIVE_INFINITY) > 0);
    if (kept.length < visible.length) this.show(kept);
    else this.scheduleNextExpiry();
  }

  /** @returns The time until the first notice expires, or undefined while none is going to. */
  private nextExpiry(): number | undefined {
    if (!this.isTimeRunning || this.timeLeftMs.size === 0) return undefined;
    return Math.max(0, Math.min(...this.timeLeftMs.values()));
  }

  /** Nobody pausing and a region to show the notices: one nobody can see must not expire. */
  private get isTimeRunning(): boolean {
    return this.pauseHolders.size === 0 && this.current.regionOwner !== null;
  }

  private settleTime(): void {
    const now = this.now();
    const elapsedMs = this.isTimeRunning ? now - this.timeSettledAt : 0;
    this.timeLeftMs = new Map([...this.timeLeftMs].map(([shown, leftMs]) => [shown, leftMs - elapsedMs]));
    this.timeSettledAt = now;
  }

  private scheduleNextExpiry(): void {
    this.cancelPendingExpiry?.();
    const delayMs = this.nextExpiry();
    this.cancelPendingExpiry = delayMs === undefined ? null : this.schedule(this.expire, delayMs);
  }
}
