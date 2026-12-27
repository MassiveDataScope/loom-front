import { describe, expect, it } from "vitest";
import type { SystemNotice, SystemNotifier, SystemPermission } from "../../live/index.js";

/** The situation a case puts a notifier in. */
export interface SystemNotifierScenario {
  /** The permission the notifier starts with; `unavailable` when the browser cannot notify. */
  readonly permission: SystemPermission;
  /** What the person will answer if asked. */
  readonly answer: SystemPermission;
  readonly isPageHidden: boolean;
}

/** A notifier under test, and the way to see what it has on show. */
export interface SystemNotifierHarness {
  readonly notifier: SystemNotifier;
  /** The notices on show: one for each tag. */
  shown(): readonly SystemNotice[];
}

/** Builds a new notifier in a scenario: a new one for each case. */
export type SystemNotifierFactory = (scenario: SystemNotifierScenario) => SystemNotifierHarness;

/** What every `SystemNotifier` promises (its TSDoc), for the double and for any adapter alike. */
export function describeSystemNotifierContract(name: string, makeHarness: SystemNotifierFactory): void {
  describe(`${name} honours the SystemNotifier contract`, () => {
    const ready: SystemNotifierScenario = { permission: "granted", answer: "granted", isPageHidden: true };
    const notice: SystemNotice = { tag: "job-7", text: "Your export is ready" };

    it("says the permission it has", () => {
      for (const permission of ["default", "granted", "denied"] as const)
        expect(makeHarness({ ...ready, permission }).notifier.permission).toBe(permission);
    });

    it("answers what the person decides, and then says so", async () => {
      for (const answer of ["granted", "denied"] as const) {
        const { notifier } = makeHarness({ ...ready, permission: "default", answer });
        await expect(notifier.requestPermission()).resolves.toBe(answer);
        expect(notifier.permission).toBe(answer);
      }
    });

    it("never asks again once denied", async () => {
      const { notifier } = makeHarness({ ...ready, permission: "denied" });
      await expect(notifier.requestPermission()).resolves.toBe("denied");
      expect(notifier.permission).toBe("denied");
    });

    it("shows nothing until granted", () => {
      for (const permission of ["default", "denied"] as const) {
        const harness = makeHarness({ ...ready, permission });
        harness.notifier.show(notice);
        expect(harness.shown()).toEqual([]);
      }
    });

    it("shows nothing while the page is visible", () => {
      const harness = makeHarness({ ...ready, isPageHidden: false });
      harness.notifier.show(notice);
      expect(harness.shown()).toEqual([]);
    });

    it("shows the text and tag when granted and hidden", () => {
      const harness = makeHarness(ready);
      harness.notifier.show(notice);
      expect(harness.shown()).toEqual([notice]);
    });

    it("keeps one notice per tag, the last one", () => {
      const harness = makeHarness(ready);
      harness.notifier.show({ tag: "a", text: "first" });
      harness.notifier.show({ tag: "b", text: "other" });
      harness.notifier.show({ tag: "a", text: "second" });
      const texts = harness.shown().map((shown) => shown.text);
      texts.sort((one, other) => one.localeCompare(other));
      expect(texts).toEqual(["other", "second"]);
    });

    it("keeps every notice that has no tag", () => {
      const harness = makeHarness(ready);
      harness.notifier.show({ text: "first" });
      harness.notifier.show({ text: "second" });
      expect(harness.shown()).toEqual([{ text: "first" }, { text: "second" }]);
    });

    it("does nothing and never throws when unavailable", async () => {
      const harness = makeHarness({ ...ready, permission: "unavailable" });
      await expect(harness.notifier.requestPermission()).resolves.toBe("unavailable");
      expect(harness.notifier.permission).toBe("unavailable");
      expect(() => harness.notifier.show(notice)).not.toThrow();
      expect(harness.shown()).toEqual([]);
    });
  });
}
