import type { NoticeCenter, NoticeInit } from "../core/index.js";
import type { ServerEvent, ServerEventSource } from "./server-event.js";
import type { SystemNotifier } from "./system-notifier.js";

/** The notice an event deserves, and what tells it apart and says it outside the page. */
export interface EventNotice extends NoticeInit {
  /** What tells this notice from another when the event has no id: an equal key never notifies twice. */
  readonly key?: string;
  /** Text for the operating system's notification, without sensitive data: it may show on a locked screen. Without it, there is none. */
  readonly systemText?: string;
}

export interface EventNoticesOptions {
  readonly channel: ServerEventSource;
  readonly center: Pick<NoticeCenter, "notify">;
  /** The notice an event deserves, or null for none. */
  readonly toNotice: (event: ServerEvent) => EventNotice | null;
  /** Without it, nothing is notified outside the page. */
  readonly system?: SystemNotifier;
  /** Told what `toNotice`, the centre or `system` threw; what it throws itself is swallowed. */
  readonly onProblem?: (error: unknown) => void;
}

const REMEMBERED_IDENTITIES = 1_000;

/**
 * Turns the events of a channel into notices of a `NoticeCenter`, from construction until `dispose`.
 *
 * - The identity of a notice is its `key`, else the event's id; a key and an id that read the same are different. One
 *   among the last 1,000 notified does nothing, even if its notice was closed since. Without either, every event
 *   notifies.
 * - A notice the centre refuses is not remembered, so it may come again fixed.
 * - With a `system` notifier, a `systemText` that is not blank is shown there too. Its tag is the notice's `id` when
 *   the product gave one, else the identity, else none. A tag lets several tabs replace each other's notification.
 * - Nothing it calls can throw back into the channel: the error goes to `onProblem`.
 */
export class EventNotices {
  private readonly center: Pick<NoticeCenter, "notify">;
  private readonly toNotice: (event: ServerEvent) => EventNotice | null;
  private readonly system: SystemNotifier | undefined;
  private readonly onProblem: ((error: unknown) => void) | undefined;
  /** In order of arrival: a set gives back the oldest first. */
  private readonly notified = new Set<string>();
  private readonly stopListening: () => void;
  private isDisposed = false;

  constructor({ channel, center, toNotice, system, onProblem }: EventNoticesOptions) {
    this.center = center;
    this.toNotice = toNotice;
    this.system = system;
    this.onProblem = onProblem;
    this.stopListening = channel.onEvent((event) => this.receive(event));
  }

  /** Stops listening. Calling it again does nothing. */
  dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.stopListening();
  }

  private receive(event: ServerEvent): void {
    try {
      this.raise(event);
    } catch (error) {
      this.report(error);
    }
  }

  private raise(event: ServerEvent): void {
    const notice = this.toNotice(event);
    if (notice === null) return;
    const identity = this.identityOf(notice.key, event.id);
    if (identity !== undefined && this.notified.has(identity)) return;
    // Field by field: the product's object may carry more than a `NoticeInit`.
    const { id, tone, title, detail, action, durationMs, systemText } = notice;
    // Remembered first: a subscriber of the centre may bring the same event back while it is told.
    if (identity !== undefined) this.notified.add(identity);
    try {
      this.center.notify({ id, tone, title, detail, action, durationMs });
    } catch (error) {
      if (identity !== undefined) this.notified.delete(identity);
      throw error;
    }
    this.forgetOldest();
    if (!systemText?.trim()) return;
    const tag = id ?? identity;
    this.system?.show({ ...(tag !== undefined && { tag }), text: systemText });
  }

  /** Prefixed, so that a key never matches an event's id. */
  private identityOf(key: string | undefined, eventId: string | undefined): string | undefined {
    if (key !== undefined) return `key:${key}`;
    return eventId === undefined ? undefined : `id:${eventId}`;
  }

  private forgetOldest(): void {
    for (const oldest of this.notified) {
      if (this.notified.size <= REMEMBERED_IDENTITIES) return;
      this.notified.delete(oldest);
    }
  }

  private report(error: unknown): void {
    try {
      this.onProblem?.(error);
    } catch {
      // The channel must not hear of it, and there is nobody left to tell.
    }
  }
}
