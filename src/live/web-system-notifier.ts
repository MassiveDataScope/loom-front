import type { SystemNotice, SystemNotifier, SystemPermission } from "./system-notifier.js";

/**
 * `SystemNotifier` over the browser's `Notification`. Building it asks for nothing. It is `unavailable` where there is
 * no `Notification`, outside a secure context, and from the first time the browser refuses to construct one (Chrome on
 * Android, which asks for a service worker). Clicking a notification brings the window to the front and closes it.
 */
export class WebSystemNotifier implements SystemNotifier {
  private isRefused = false;

  get permission(): SystemPermission {
    const isAvailable = !this.isRefused && typeof Notification !== "undefined" && globalThis.isSecureContext !== false;
    return isAvailable ? Notification.permission : "unavailable";
  }

  async requestPermission(): Promise<SystemPermission> {
    if (this.permission === "unavailable") return "unavailable";
    try {
      return await Notification.requestPermission();
    } catch {
      return this.permission;
    }
  }

  show({ tag, text }: SystemNotice): void {
    if (this.permission !== "granted" || globalThis.document?.visibilityState !== "hidden") return;
    try {
      const notification = new Notification(text, tag === undefined ? {} : { tag });
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      this.isRefused = true;
    }
  }
}
