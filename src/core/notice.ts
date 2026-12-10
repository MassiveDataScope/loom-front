export const NOTICE_TONES = ["info", "success", "warning", "error"] as const;
export type NoticeTone = (typeof NOTICE_TONES)[number];

/** The shortest time a notice that expires by itself stays up, so it can be read. */
export const MIN_NOTICE_DURATION_MS = 5000;

/** What the person can do about a notice. */
export interface NoticeAction {
  /** Text of the control; the product passes it translated. */
  readonly label: string;
  /**
   * Called when the person chooses the action. The notice closes afterwards, and stays open when this throws. When it
   * returns a promise, the notice closes once the promise resolves, and stays open when it rejects.
   */
  onSelect(): void | Promise<void>;
}

/** What a product says to raise a notice. Every text is the product's own. */
export interface NoticeInit {
  /** Names the notice so the product can dismiss it later. The centre counts one when it is left out; raising an id that is on show updates that notice. */
  readonly id?: string;
  readonly tone: NoticeTone;
  readonly title: string;
  /** More about the title. One that is empty or only whitespace counts as none. */
  readonly detail?: string;
  readonly action?: NoticeAction;
  /** How long the notice stays up when it expires by itself, a finite number; raised to `MIN_NOTICE_DURATION_MS` when shorter. */
  readonly durationMs?: number;
}

/** Something the person should know: a tone, a title, and perhaps a detail and an action. It never changes once built. */
export class Notice {
  private constructor(
    readonly id: string,
    readonly tone: NoticeTone,
    readonly title: string,
    readonly detail: string | undefined,
    readonly action: NoticeAction | undefined,
    readonly durationMs: number,
  ) {
    Object.freeze(this);
  }

  /**
   * @param defaultDurationMs - Used when `init` asks for no duration.
   * @throws RangeError when the title is empty or only whitespace (a notice without text cannot be announced),
   *   when the tone is not one of `NOTICE_TONES`, or when the duration is not a finite number.
   */
  static fromInit(init: NoticeInit, id: string, defaultDurationMs: number): Notice {
    if (init.title.trim() === "") throw new RangeError("A notice needs a title.");
    if (!NOTICE_TONES.includes(init.tone))
      throw new RangeError(`A notice's tone must be one of ${NOTICE_TONES.join(", ")}.`);
    const durationMs = Notice.readableDurationMs(init.durationMs ?? defaultDurationMs);
    const detail = init.detail?.trim() === "" ? undefined : init.detail;
    const action = init.action && Object.freeze({ label: init.action.label, onSelect: init.action.onSelect });
    return new Notice(id, init.tone, init.title, detail, action, durationMs);
  }

  /**
   * @returns The duration, raised to `MIN_NOTICE_DURATION_MS` when shorter.
   * @throws RangeError when the duration is not a finite number.
   */
  static readableDurationMs(durationMs: number): number {
    if (!Number.isFinite(durationMs))
      throw new RangeError("A notice's duration must be a finite number of milliseconds.");
    return Math.max(durationMs, MIN_NOTICE_DURATION_MS);
  }

  /** Whether the notice leaves by itself: only passing news nobody has to act on. */
  get isAutoExpiring(): boolean {
    return (this.tone === "info" || this.tone === "success") && this.action === undefined;
  }

  /** Whether the notice is announced ahead of what assistive technology is reading. */
  get isUrgent(): boolean {
    return this.tone === "error";
  }
}
