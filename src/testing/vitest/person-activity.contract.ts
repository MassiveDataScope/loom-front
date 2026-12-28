import { describe, expect, it, vi } from "vitest";
import type { PersonActivity } from "../../session/index.js";

/** A person in front of one page, moved by a test. */
export interface PersonActivityHarness {
  readonly activity: PersonActivity;
  /** The person does something. */
  act(): void;
  /** The person goes to another page. */
  leave(): void;
  comeBack(): void;
}

export type PersonActivityFactory = () => PersonActivityHarness;

/** What every `PersonActivity` promises (its TSDoc), for the double and the adapter. */
export function describePersonActivityContract(name: string, makeHarness: PersonActivityFactory): void {
  describe(`${name} honours the PersonActivity contract`, () => {
    it("says each time that there was activity, and nothing about it", () => {
      const { activity, act } = makeHarness();
      const heard = vi.fn();
      activity.onActivity(heard);
      act();
      act();
      expect(heard.mock.calls).toEqual([[], []]);
    });

    it("says that the person came back, which is not activity, and leaving is neither", () => {
      const { activity, leave, comeBack } = makeHarness();
      const acted = vi.fn();
      const returned = vi.fn();
      activity.onActivity(acted);
      activity.onReturn(returned);
      leave();
      expect(returned).not.toHaveBeenCalled();
      comeBack();
      expect(returned.mock.calls.length).toBeGreaterThan(0);
      expect(returned.mock.calls[0]).toEqual([]);
      expect(acted).not.toHaveBeenCalled();
    });

    it("says whether the page can be seen", () => {
      const { activity, leave, comeBack } = makeHarness();
      expect(activity.isVisible).toBe(true);
      leave();
      expect(activity.isVisible).toBe(false);
      comeBack();
      expect(activity.isVisible).toBe(true);
    });

    it("stops calling a listener that left", () => {
      const { activity, act, leave, comeBack } = makeHarness();
      const acted = vi.fn();
      const returned = vi.fn();
      activity.onActivity(acted)();
      activity.onReturn(returned)();
      act();
      leave();
      comeBack();
      expect([acted.mock.calls.length, returned.mock.calls.length]).toEqual([0, 0]);
    });

    it("tells the other listeners when one throws", () => {
      const { activity, act } = makeHarness();
      const heard = vi.fn();
      activity.onActivity(() => {
        throw new Error("a listener that fails");
      });
      activity.onActivity(heard);
      act();
      expect(heard).toHaveBeenCalledOnce();
    });
  });
}
