import { describe, expect, it, vi } from "vitest";
import type { SessionChange, SessionTabs } from "../../session/index.js";

/** The tabs of one product, each able to tell the others. */
export interface SessionTabsHarness {
  /** Another tab of the same product. */
  open(): SessionTabs;
}

/** Builds a new set of tabs, apart from any earlier one: a new one for each case. */
export type SessionTabsFactory = () => SessionTabsHarness;

/** What every `SessionTabs` promises where tabs can be coordinated (its TSDoc), for the double and the adapter. */
export function describeSessionTabsContract(name: string, makeHarness: SessionTabsFactory): void {
  describe(`${name} honours the SessionTabs contract`, () => {
    const expired: SessionChange = { kind: "ended", reason: "expired" };
    const signedOut: SessionChange = { kind: "ended", reason: "signed_out" };
    const started: SessionChange = { kind: "started" };

    /** A tab and what it has been told so far. */
    const listeningTab = (harness: SessionTabsHarness) => {
      const tab = harness.open();
      const heard: SessionChange[] = [];
      const leave = tab.onChange((change) => heard.push(change));
      return { tab, heard, leave };
    };

    /** Long enough for a change already announced to arrive. */
    const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

    it("tells every other tab, in order", async () => {
      const harness = makeHarness();
      const sender = harness.open();
      const others = [listeningTab(harness), listeningTab(harness)];
      for (const change of [started, expired, signedOut]) sender.announce(change);
      await settled();
      for (const { heard } of others) expect(heard).toEqual([started, expired, signedOut]);
    });

    it("does not tell the tab that announced", async () => {
      const harness = makeHarness();
      const sender = listeningTab(harness);
      sender.tab.announce(started);
      await settled();
      expect(sender.heard).toEqual([]);
    });

    it("stops telling a listener that left", async () => {
      const harness = makeHarness();
      const sender = harness.open();
      const other = listeningTab(harness);
      other.leave();
      sender.announce(started);
      await settled();
      expect(other.heard).toEqual([]);
    });

    it("tells the other listeners when one throws", async () => {
      const harness = makeHarness();
      const sender = harness.open();
      const receiver = harness.open();
      const heard = vi.fn();
      receiver.onChange(() => {
        throw new Error("a listener that fails");
      });
      receiver.onChange(heard);
      sender.announce(started);
      await settled();
      expect(heard).toHaveBeenCalledExactlyOnceWith(started);
    });

    it("gives what the task in its turn gives", async () => {
      await expect(
        makeHarness()
          .open()
          .takeTurn(() => Promise.resolve(7)),
      ).resolves.toBe(7);
    });

    it("never runs two turns at once, in any tab", async () => {
      const harness = makeHarness();
      const tabs = [harness.open(), harness.open(), harness.open()];
      let running = 0;
      let most = 0;
      let done = 0;
      await Promise.all(
        tabs.map((tab) =>
          tab.takeTurn(async () => {
            most = Math.max(most, ++running);
            await settled();
            running--;
            done++;
          }),
        ),
      );
      expect({ most, done }).toEqual({ most: 1, done: 3 });
    });

    it("gives the turn back when the task fails, and passes its failure on", async () => {
      const harness = makeHarness();
      const failure = new Error("the task failed");
      await expect(harness.open().takeTurn(() => Promise.reject(failure))).rejects.toBe(failure);
      await expect(harness.open().takeTurn(() => Promise.resolve("next"))).resolves.toBe("next");
    });
  });
}
