import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSystemNotifier } from "../../../src/live/web-system-notifier";

/** Stands in for the browser's `Notification`: records what is constructed and what is asked. */
class FakeNotification {
  static permission: NotificationPermission = "granted";
  static requestPermission = vi.fn<() => Promise<NotificationPermission>>();
  static created: FakeNotification[] = [];
  static refusal: Error | null = null;
  onclick: (() => void) | null = null;
  readonly close = vi.fn();

  constructor(
    readonly text: string,
    readonly options: NotificationOptions,
  ) {
    if (FakeNotification.refusal) throw FakeNotification.refusal;
    FakeNotification.created.push(this);
  }
}

const NOTICE = { tag: "job-7", text: "Your export is ready" };

describe("WebSystemNotifier", () => {
  const page = { visibilityState: "hidden" };
  const focus = vi.fn();

  beforeEach(() => {
    FakeNotification.permission = "granted";
    FakeNotification.requestPermission = vi.fn<() => Promise<NotificationPermission>>().mockResolvedValue("granted");
    FakeNotification.created = [];
    FakeNotification.refusal = null;
    page.visibilityState = "hidden";
    focus.mockClear();
    vi.stubGlobal("Notification", FakeNotification);
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("document", page);
    vi.stubGlobal("window", { focus });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("asks for nothing when it is built", () => {
    FakeNotification.permission = "default";
    const notifier = new WebSystemNotifier();
    expect(notifier.permission).toBe("default");
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it.each(["default", "granted", "denied"] as const)("says the browser's permission: %s", (permission) => {
    FakeNotification.permission = permission;
    expect(new WebSystemNotifier().permission).toBe(permission);
  });

  it.each([
    ["there is no Notification", "Notification", undefined],
    ["the context is not secure", "isSecureContext", false],
  ])("is unavailable when %s, asks nothing and shows nothing", async (_case, name, value) => {
    vi.stubGlobal(name, value);
    const notifier = new WebSystemNotifier();
    expect(notifier.permission).toBe("unavailable");
    await expect(notifier.requestPermission()).resolves.toBe("unavailable");
    expect(() => notifier.show(NOTICE)).not.toThrow();
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
    expect(FakeNotification.created).toEqual([]);
  });

  it("asks the browser and answers what it answers", async () => {
    FakeNotification.permission = "default";
    FakeNotification.requestPermission.mockResolvedValue("denied");
    await expect(new WebSystemNotifier().requestPermission()).resolves.toBe("denied");
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1);
  });

  it.each(["granted", "denied"] as const)("does not ask again once the person has decided: %s", async (permission) => {
    FakeNotification.permission = permission;
    await expect(new WebSystemNotifier().requestPermission()).resolves.toBe(permission);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it("answers the current permission when asking rejects", async () => {
    FakeNotification.permission = "default";
    FakeNotification.requestPermission.mockRejectedValue(new Error("no gesture"));
    await expect(new WebSystemNotifier().requestPermission()).resolves.toBe("default");
  });

  it("answers the current permission when asking throws", async () => {
    FakeNotification.permission = "default";
    FakeNotification.requestPermission.mockImplementation(() => {
      throw new TypeError("not here");
    });
    await expect(new WebSystemNotifier().requestPermission()).resolves.toBe("default");
  });

  it("constructs a notification with the text and the tag, and nothing else", () => {
    new WebSystemNotifier().show(NOTICE);
    expect(FakeNotification.created.map(({ text, options }) => ({ text, options }))).toEqual([
      { text: NOTICE.text, options: { tag: NOTICE.tag } },
    ]);
  });

  it.each(["default", "denied"] as const)("shows nothing while the permission is %s", (permission) => {
    FakeNotification.permission = permission;
    new WebSystemNotifier().show(NOTICE);
    expect(FakeNotification.created).toEqual([]);
  });

  it("shows nothing while the page is visible", () => {
    page.visibilityState = "visible";
    new WebSystemNotifier().show(NOTICE);
    expect(FakeNotification.created).toEqual([]);
  });

  it("shows nothing and does not throw where there is no document", () => {
    vi.stubGlobal("document", undefined);
    expect(() => new WebSystemNotifier().show(NOTICE)).not.toThrow();
    expect(FakeNotification.created).toEqual([]);
  });

  it("focuses the window and closes the notification when it is clicked", () => {
    new WebSystemNotifier().show(NOTICE);
    const [notification] = FakeNotification.created;
    expect(focus).not.toHaveBeenCalled();
    notification?.onclick?.();
    expect(focus).toHaveBeenCalledTimes(1);
    expect(notification?.close).toHaveBeenCalledTimes(1);
  });

  it("is unavailable once constructing a notification has thrown, without throwing itself", async () => {
    FakeNotification.refusal = new TypeError("Illegal constructor");
    const notifier = new WebSystemNotifier();
    expect(() => notifier.show(NOTICE)).not.toThrow();
    FakeNotification.refusal = null;
    expect(notifier.permission).toBe("unavailable");
    await expect(notifier.requestPermission()).resolves.toBe("unavailable");
    notifier.show(NOTICE);
    expect(FakeNotification.created).toEqual([]);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });
});
