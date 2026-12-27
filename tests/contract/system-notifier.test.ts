import { afterEach, vi } from "vitest";
import type { SystemNotice } from "../../src/live/system-notifier";
import { WebSystemNotifier } from "../../src/live/web-system-notifier";
import { MemorySystemNotifier } from "../../src/testing/live-doubles";
import {
  describeSystemNotifierContract,
  type SystemNotifierScenario,
} from "../../src/testing/vitest/system-notifier.contract";

/**
 * Stubs the globals of a browser in a scenario: it asks only while undecided, and replaces a notification with a
 * later one of the same tag, never one that has none.
 */
class FakeBrowser {
  private readonly onShow = new Map<string | symbol, SystemNotice>();

  constructor({ permission, answer, isPageHidden }: SystemNotifierScenario) {
    const onShow = this.onShow;
    class FakeNotification {
      static permission = permission;

      static requestPermission(): Promise<string> {
        if (FakeNotification.permission === "default") FakeNotification.permission = answer;
        return Promise.resolve(FakeNotification.permission);
      }

      constructor(text: string, { tag }: { tag?: string }) {
        onShow.set(tag ?? Symbol(), tag === undefined ? { text } : { tag, text });
      }
    }
    vi.stubGlobal("Notification", permission === "unavailable" ? undefined : FakeNotification);
    vi.stubGlobal("isSecureContext", true);
    vi.stubGlobal("document", { visibilityState: isPageHidden ? "hidden" : "visible" });
  }

  shown(): readonly SystemNotice[] {
    return [...this.onShow.values()];
  }
}

afterEach(() => vi.unstubAllGlobals());

describeSystemNotifierContract("MemorySystemNotifier", (scenario) => {
  const notifier = new MemorySystemNotifier(scenario);
  return { notifier, shown: () => notifier.shown };
});

describeSystemNotifierContract("WebSystemNotifier", (scenario) => {
  const browser = new FakeBrowser(scenario);
  return { notifier: new WebSystemNotifier(), shown: () => browser.shown() };
});
