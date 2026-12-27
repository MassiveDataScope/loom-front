import type { SystemNotice, SystemNotifier, SystemPermission } from "../live/index.js";

export interface MemorySystemNotifierOptions {
  /** The permission it starts with: `default` unless given. */
  readonly permission?: SystemPermission;
  /** What the person will answer when asked: `granted` unless given. */
  readonly answer?: SystemPermission;
  /** Whether the person cannot see the page: true unless given. */
  readonly isPageHidden?: boolean;
}

/** In-memory `SystemNotifier`: what a test uses in place of the browser's notifications. */
export class MemorySystemNotifier implements SystemNotifier {
  protected notices: readonly SystemNotice[] = [];
  protected readonly isPageHidden: boolean;
  private currentPermission: SystemPermission;
  private readonly answer: SystemPermission;

  constructor({ permission = "default", answer = "granted", isPageHidden = true }: MemorySystemNotifierOptions = {}) {
    this.currentPermission = permission;
    this.answer = answer;
    this.isPageHidden = isPageHidden;
  }

  get permission(): SystemPermission {
    return this.currentPermission;
  }

  /** The notices on show, one for each tag. */
  get shown(): readonly SystemNotice[] {
    return this.notices;
  }

  requestPermission(): Promise<SystemPermission> {
    if (this.currentPermission === "default") this.currentPermission = this.answer;
    return Promise.resolve(this.currentPermission);
  }

  show(notice: SystemNotice): void {
    if (this.currentPermission === "granted" && this.isPageHidden) this.keep(notice);
  }

  /** Puts a notice on show, in place of the one of the same tag, if it has any. */
  protected keep(notice: SystemNotice): void {
    this.notices = [...this.notices.filter((shown) => shown.tag === undefined || shown.tag !== notice.tag), notice];
  }
}
