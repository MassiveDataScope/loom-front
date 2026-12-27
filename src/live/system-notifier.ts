/** Whether the person lets the page notify outside itself; `unavailable` when the browser cannot. */
export const SYSTEM_PERMISSIONS = ["default", "granted", "denied", "unavailable"] as const;
export type SystemPermission = (typeof SYSTEM_PERMISSIONS)[number];

/** A notification of the operating system. It may show on a locked screen: never put sensitive data in it. */
export interface SystemNotice {
  /** Names the matter: a later notice with the same tag replaces this one, even from another tab. Without it, none does. */
  readonly tag?: string;
  readonly text: string;
}

/** Notifies the person outside the page, once they have allowed it. */
export interface SystemNotifier {
  readonly permission: SystemPermission;
  /** Asks the person. Call it only from a gesture of theirs, such as a click; it never rejects. */
  requestPermission(): Promise<SystemPermission>;
  /** Shows the notice when the person granted it and cannot see the page; otherwise does nothing. It never throws. */
  show(notice: SystemNotice): void;
}
