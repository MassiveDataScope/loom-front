import { describe, expect, it, vi } from "vitest";
import type { NoticeInit } from "../../../src/core/notice";
import { NoticeCenter, PAUSE_REASONS } from "../../../src/core/notice-center";
import { ManualTime } from "../../support/manual-time";

describe("NoticeCenter", () => {
  it("gives each notice a counted id unless the product brings its own", () => {
    const center = new NoticeCenter();

    expect(center.notify({ tone: "info", title: "First" })).toBe("notice-1");
    expect(center.notify({ id: "export", tone: "info", title: "Second" })).toBe("export");
    expect(center.notify({ tone: "info", title: "Third" })).toBe("notice-2");
  });

  it("shows a notice in its first revision, in order of arrival", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "success", title: "First" });
    center.notify({ tone: "error", title: "Second", detail: "Why" });

    expect(center.getSnapshot().visible.map((shown) => [shown.notice.id, shown.notice.title, shown.revision])).toEqual([
      ["notice-1", "First", 1],
      ["notice-2", "Second", 1],
    ]);
  });

  it("gives a notice the centre's duration unless the notice asks for its own", () => {
    const center = new NoticeCenter({ defaultDurationMs: 8000 });
    center.notify({ tone: "info", title: "Default" });
    center.notify({ tone: "info", title: "Own", durationMs: 12_000 });

    expect(center.getSnapshot().visible.map((shown) => shown.notice.durationMs)).toEqual([8000, 12_000]);
  });

  it("lasts six seconds by default", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "info", title: "Default" });

    expect(center.getSnapshot().visible[0]?.notice.durationMs).toBe(6000);
  });

  it("dismisses a notice by its id and keeps the others", () => {
    const center = new NoticeCenter();
    const first = center.notify({ tone: "info", title: "First" });
    const second = center.notify({ tone: "info", title: "Second" });

    center.dismiss(first);

    expect(center.getSnapshot().visible.map((shown) => shown.notice.id)).toEqual([second]);
  });

  it("clears every notice", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "info", title: "First" });
    center.notify({ tone: "error", title: "Second" });

    center.clear();

    expect(center.getSnapshot().visible).toEqual([]);
  });

  it("does not fail, change or tell anyone when asked to dismiss or clear what is not there", () => {
    const center = new NoticeCenter();
    const listener = vi.fn();
    center.subscribe(listener);
    const before = center.getSnapshot();

    center.dismiss("missing");
    center.clear();

    expect(center.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it("tells its subscribers after every change, until they unsubscribe", () => {
    const center = new NoticeCenter();
    const listener = vi.fn();
    const unsubscribe = center.subscribe(listener);

    const id = center.notify({ tone: "info", title: "First" });
    expect(listener).toHaveBeenCalledTimes(1);
    center.dismiss(id);
    expect(listener).toHaveBeenCalledTimes(2);
    center.notify({ tone: "info", title: "Second" });
    center.clear();
    expect(listener).toHaveBeenCalledTimes(4);

    unsubscribe();
    center.notify({ tone: "info", title: "Third" });
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("reports a subscriber that throws and still tells the others", () => {
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const center = new NoticeCenter();
    const broken = new Error("broken");
    const later = vi.fn();
    center.subscribe(() => {
      throw broken;
    });
    center.subscribe(later);

    center.notify({ tone: "info", title: "Saved" });

    expect(later).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledExactlyOnceWith(broken);
    vi.unstubAllGlobals();
  });

  it("shows the change to a subscriber that reads the snapshot when told", () => {
    const center = new NoticeCenter();
    const seen: number[] = [];
    center.subscribe(() => seen.push(center.getSnapshot().visible.length));

    center.notify({ tone: "info", title: "First" });

    expect(seen).toEqual([1]);
  });

  it("answers the same snapshot while nothing changes, and a new immutable one after a change", () => {
    const center = new NoticeCenter();
    const empty = center.getSnapshot();
    expect(center.getSnapshot()).toBe(empty);

    center.notify({ tone: "info", title: "First" });
    const shown = center.getSnapshot();

    expect(shown).not.toBe(empty);
    expect(center.getSnapshot()).toBe(shown);
    expect(empty.visible).toEqual([]);
    expect(Object.isFrozen(shown)).toBe(true);
    expect(Object.isFrozen(shown.visible)).toBe(true);
    expect(Object.isFrozen(shown.visible[0])).toBe(true);
  });

  it("keeps showing the very same notice across later changes", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "info", title: "First" });
    const first = center.getSnapshot().visible[0];

    center.notify({ tone: "info", title: "Second" });

    expect(center.getSnapshot().visible[0]).toBe(first);
  });

  it("has no region owner until a region claims it, and none again once it is released", () => {
    const center = new NoticeCenter();
    const region = {};
    expect(center.getSnapshot().regionOwner).toBeNull();

    const release = center.claimRegion(region);
    expect(center.getSnapshot().regionOwner).toBe(region);

    release();
    expect(center.getSnapshot().regionOwner).toBeNull();
  });

  it("keeps a second claimant waiting and hands it the region when the owner releases", () => {
    const center = new NoticeCenter();
    const first = {};
    const second = {};
    const third = {};
    const releaseFirst = center.claimRegion(first);
    center.claimRegion(second);
    center.claimRegion(third);
    expect(center.getSnapshot().regionOwner).toBe(first);

    releaseFirst();

    expect(center.getSnapshot().regionOwner).toBe(second);
  });

  it("forgets a waiting claimant that gives up, so it never becomes the owner", () => {
    const center = new NoticeCenter();
    const third = {};
    const releaseFirst = center.claimRegion({});
    const releaseSecond = center.claimRegion({});
    center.claimRegion(third);

    releaseSecond();
    releaseFirst();

    expect(center.getSnapshot().regionOwner).toBe(third);
  });

  it("ignores a release that comes twice, so it never frees a later claim", () => {
    const center = new NoticeCenter();
    const region = {};
    const release = center.claimRegion(region);
    release();
    center.claimRegion(region);

    release();

    expect(center.getSnapshot().regionOwner).toBe(region);
  });

  it("tells its subscribers when the region changes hands, and not when a claimant only waits", () => {
    const center = new NoticeCenter();
    const listener = vi.fn();
    center.subscribe(listener);

    const releaseFirst = center.claimRegion({});
    expect(listener).toHaveBeenCalledTimes(1);
    const releaseSecond = center.claimRegion({});
    expect(listener).toHaveBeenCalledTimes(1);
    releaseFirst();
    expect(listener).toHaveBeenCalledTimes(2);
    releaseSecond();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it("keeps the notices on show when the region changes hands", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "info", title: "First" });
    const { visible } = center.getSnapshot();

    center.claimRegion({})();

    expect(center.getSnapshot().visible).toBe(visible);
  });

  it("hands out subscribe and getSnapshot bound, so they work detached from the centre", () => {
    const center = new NoticeCenter();
    const { subscribe, getSnapshot } = center;
    const listener = vi.fn();
    subscribe(listener);

    center.notify({ tone: "info", title: "First" });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(getSnapshot().visible).toHaveLength(1);
  });

  it("tells of a change only those subscribed when it happened", () => {
    const center = new NoticeCenter();
    const late = vi.fn();
    const leaving = vi.fn();
    center.subscribe(() => {
      center.subscribe(late);
      unsubscribeLeaving();
    });
    const unsubscribeLeaving = center.subscribe(leaving);

    center.notify({ tone: "info", title: "First" });

    expect(late).not.toHaveBeenCalled();
    expect(leaving).toHaveBeenCalledTimes(1);
  });

  it("updates a notice in its place when its id is raised again, in a new revision", () => {
    const center = new NoticeCenter();
    center.notify({ id: "export", tone: "info", title: "Exporting" });
    center.notify({ tone: "info", title: "Other" });
    const listener = vi.fn();
    center.subscribe(listener);

    expect(center.notify({ id: "export", tone: "success", title: "Export ready" })).toBe("export");

    expect(center.getSnapshot().visible.map((shown) => [shown.notice.id, shown.notice.title, shown.revision])).toEqual([
      ["export", "Export ready", 2],
      ["notice-1", "Other", 1],
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("never counts an id that is already on show", () => {
    const center = new NoticeCenter();
    center.notify({ id: "notice-1", tone: "info", title: "The product's own" });

    expect(center.notify({ tone: "info", title: "Counted" })).toBe("notice-2");

    expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["The product's own", "Counted"]);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses to be built with the default duration %s",
    (defaultDurationMs) => {
      expect(() => new NoticeCenter({ defaultDurationMs })).toThrow(RangeError);
    },
  );

  it("raises a default duration below the minimum reading time", () => {
    const center = new NoticeCenter({ defaultDurationMs: 100 });
    center.notify({ tone: "info", title: "Default" });

    expect(center.getSnapshot().visible[0]?.notice.durationMs).toBe(5000);
  });

  it("refuses a notice whose tone or duration is not valid, and leaves the queue as it was", () => {
    const center = new NoticeCenter();
    const before = center.getSnapshot();

    expect(() => center.notify({ tone: "danger", title: "Saved" } as unknown as NoticeInit)).toThrow(RangeError);
    expect(() => center.notify({ tone: "info", title: "Saved", durationMs: Number.NaN })).toThrow(RangeError);

    expect(center.getSnapshot()).toBe(before);
  });

  it("refuses a notice with an empty title and leaves the queue and the id counter as they were", () => {
    const center = new NoticeCenter();
    center.notify({ tone: "info", title: "First" });
    const listener = vi.fn();
    center.subscribe(listener);
    const before = center.getSnapshot();

    expect(() => center.notify({ tone: "info", title: "  " })).toThrow(RangeError);

    expect(center.getSnapshot()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
    expect(center.notify({ tone: "info", title: "Second" })).toBe("notice-2");
  });

  describe("expiry", () => {
    it("takes an info notice away when its duration has passed, and tells its subscribers", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });
      const listener = vi.fn();
      center.subscribe(listener);

      time.advance(5999);
      expect(center.getSnapshot().visible).toHaveLength(1);
      time.advance(1);

      expect(center.getSnapshot().visible).toEqual([]);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("takes a success notice away too", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "success", title: "Saved" });

      time.advance(6000);

      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("keeps one pending wake-up at most, set to the nearest expiry", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});

      center.notify({ tone: "info", title: "Long", durationMs: 9000 });
      expect(time.pendingDelays).toEqual([9000]);
      center.notify({ tone: "info", title: "Short", durationMs: 7000 });
      expect(time.pendingDelays).toEqual([7000]);
      time.advance(1000);
      center.notify({ tone: "info", title: "Later", durationMs: 8000 });

      expect(time.pendingDelays).toEqual([6000]);
    });

    it("expires each notice at its own time, the nearest first", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Long", durationMs: 9000 });
      center.notify({ tone: "info", title: "Short", durationMs: 7000 });

      time.advance(7000);
      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Long"]);
      expect(time.pendingDelays).toEqual([2000]);
      time.advance(2000);

      expect(center.getSnapshot().visible).toEqual([]);
      expect(time.pendingDelays).toEqual([]);
    });

    it("takes nothing away on a wake-up that comes early, and waits again for the rest", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });
      const listener = vi.fn();
      center.subscribe(listener);
      time.advanceWithoutFiring(4000);

      time.fireEarly();

      expect(center.getSnapshot().visible).toHaveLength(1);
      expect(listener).not.toHaveBeenCalled();
      expect(time.pendingDelays).toEqual([2000]);
    });

    it("takes away on a late wake-up everything that expired meanwhile", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Short", durationMs: 7000 });
      center.notify({ tone: "info", title: "Long", durationMs: 9000 });
      time.advanceWithoutFiring(20_000);

      time.fireEarly();

      expect(center.getSnapshot().visible).toEqual([]);
      expect(time.pendingDelays).toEqual([]);
    });

    it.each([
      ["a warning", { tone: "warning", title: "Disk almost full" }],
      ["an error", { tone: "error", title: "Export failed" }],
      [
        "a notice with an action",
        { tone: "info", title: "Export ready", action: { label: "Open", onSelect: () => undefined } },
      ],
    ] as const)("never schedules %s to expire", (_kind, init) => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});

      center.notify(init);
      time.advance(3_600_000);

      expect(time.pendingDelays).toEqual([]);
      expect(center.getSnapshot().visible).toHaveLength(1);
    });

    it("cancels the wake-up when the only notice that expires is dismissed", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      const id = center.notify({ tone: "info", title: "Saved" });
      center.notify({ tone: "error", title: "Export failed" });

      center.dismiss(id);

      expect(time.pendingDelays).toEqual([]);
    });

    it("cancels the wake-up when the notices are cleared", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });

      center.clear();

      expect(time.pendingDelays).toEqual([]);
    });

    it("waits for the next expiry when the notice that expires first is dismissed", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      const short = center.notify({ tone: "info", title: "Short", durationMs: 7000 });
      center.notify({ tone: "info", title: "Long", durationMs: 9000 });
      time.advance(1000);

      center.dismiss(short);

      expect(time.pendingDelays).toEqual([8000]);
    });

    it("starts a notice's time again when its id is raised again", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ id: "export", tone: "info", title: "Exporting" });
      time.advance(4000);

      center.notify({ id: "export", tone: "success", title: "Export ready" });
      time.advance(5999);
      expect(center.getSnapshot().visible).toHaveLength(1);
      time.advance(1);

      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("stops the time of a notice that is raised again as one that stays", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ id: "export", tone: "info", title: "Exporting" });

      center.notify({ id: "export", tone: "error", title: "Export failed" });

      expect(time.pendingDelays).toEqual([]);
    });

    it("keeps for five seconds a notice that asks for less", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved", durationMs: 100 });

      time.advance(4999);
      expect(center.getSnapshot().visible).toHaveLength(1);
      time.advance(1);

      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("drives its expiry with the machine's own clock and timer unless it is given others", () => {
      vi.useFakeTimers();
      try {
        const center = new NoticeCenter();
        center.claimRegion({});
        center.notify({ tone: "info", title: "Saved" });

        vi.advanceTimersByTime(6000);

        expect(center.getSnapshot().visible).toEqual([]);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe("pause", () => {
    it("names the reasons a region may pause it for", () => {
      expect(PAUSE_REASONS).toEqual(["pointer", "focus", "hidden", "modal"]);
    });

    it("does not let time run while no region shows the notices, and starts it when one claims the centre", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.notify({ tone: "info", title: "Saved" });
      expect(time.pendingDelays).toEqual([]);
      time.advance(60_000);
      expect(center.getSnapshot().visible).toHaveLength(1);

      center.claimRegion({});

      expect(time.pendingDelays).toEqual([6000]);
      time.advance(6000);
      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("stops the time when the region is released and no other waits", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const release = center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });
      time.advance(2000);

      release();

      expect(time.pendingDelays).toEqual([]);
      time.advance(60_000);
      expect(center.getSnapshot().visible).toHaveLength(1);
      center.claimRegion({});
      expect(time.pendingDelays).toEqual([4000]);
    });

    it("keeps the time running when the region passes to a claimant that waited", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const release = center.claimRegion({});
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });
      time.advance(2000);

      release();

      expect(time.pendingDelays).toEqual([4000]);
    });

    it("stays paused until every reason is gone, then expires after the time that was left", () => {
      const holder = {};
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.notify({ tone: "info", title: "Saved" });
      time.advance(2000);

      center.pause("pointer", holder);
      center.pause("focus", holder);
      center.resume("pointer", holder);
      expect(time.pendingDelays).toEqual([]);
      time.advance(60_000);
      expect(center.getSnapshot().visible).toHaveLength(1);
      center.resume("focus", holder);

      expect(time.pendingDelays).toEqual([4000]);
      time.advance(3999);
      expect(center.getSnapshot().visible).toHaveLength(1);
      time.advance(1);
      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("gives a notice raised during a pause its whole time once the pause ends", () => {
      const holder = {};
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      center.claimRegion({});
      center.pause("modal", holder);
      center.notify({ tone: "info", title: "Saved" });
      time.advance(60_000);

      center.resume("modal", holder);

      expect(time.pendingDelays).toEqual([6000]);
    });

    it("tells its subscribers when the reasons change, and not when one is repeated", () => {
      const holder = {};
      const center = new NoticeCenter(new ManualTime());
      const listener = vi.fn();
      center.subscribe(listener);

      center.pause("pointer", holder);
      center.pause("pointer", holder);
      expect(listener).toHaveBeenCalledTimes(1);
      center.pause("hidden", holder);
      expect(listener).toHaveBeenCalledTimes(2);
      center.resume("pointer", holder);
      center.resume("pointer", holder);
      expect(listener).toHaveBeenCalledTimes(3);
      center.resume("focus", holder);
      expect(listener).toHaveBeenCalledTimes(3);
    });

    it("keeps the same snapshot through a pause, as what is on show does not change", () => {
      const holder = {};
      const center = new NoticeCenter(new ManualTime());
      const before = center.getSnapshot();

      center.pause("pointer", holder);
      center.resume("pointer", holder);

      expect(center.getSnapshot()).toBe(before);
    });

    it("stays paused for a reason while anyone still holds it", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const region = {};
      const product = {};
      center.claimRegion(region);
      center.notify({ tone: "info", title: "Saved" });
      center.pause("hidden", region);
      center.pause("hidden", product);

      center.resume("hidden", region);
      expect(time.pendingDelays).toEqual([]);
      center.resume("hidden", product);

      expect(time.pendingDelays).toEqual([6000]);
    });

    it("ignores a resume from someone who does not hold that reason", () => {
      const time = new ManualTime();
      const center = new NoticeCenter(time);
      const region = {};
      center.claimRegion(region);
      center.notify({ tone: "info", title: "Saved" });
      center.pause("focus", region);
      const listener = vi.fn();
      center.subscribe(listener);

      center.resume("focus", {});
      center.resume("pointer", region);

      expect(time.pendingDelays).toEqual([]);
      expect(listener).not.toHaveBeenCalled();
    });

    it("tells its subscribers when a second holder takes or gives back a reason", () => {
      const center = new NoticeCenter(new ManualTime());
      const first = {};
      const second = {};
      center.pause("hidden", first);
      const listener = vi.fn();
      center.subscribe(listener);

      center.pause("hidden", second);
      center.pause("hidden", second);
      expect(listener).toHaveBeenCalledTimes(1);
      center.resume("hidden", second);

      expect(listener).toHaveBeenCalledTimes(2);
    });
  });

  describe("limit", () => {
    it("shows three notices at most unless told otherwise, and keeps the rest waiting in order", () => {
      const center = new NoticeCenter(new ManualTime());

      for (let count = 1; count <= 20; count += 1) center.notify({ tone: "error", title: `Notice ${count}` });

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual([
        "Notice 1",
        "Notice 2",
        "Notice 3",
      ]);
    });

    it("shows as many notices as the product allows", () => {
      const center = new NoticeCenter({ maxVisible: 1 });

      center.notify({ tone: "error", title: "First" });
      center.notify({ tone: "error", title: "Second" });

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["First"]);
    });

    it.each([0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY])(
      "refuses to be built to show %s notices",
      (maxVisible) => {
        expect(() => new NoticeCenter({ maxVisible })).toThrow(RangeError);
      },
    );

    it("keeps the snapshot and tells nobody when a notice only joins those waiting", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      center.notify({ tone: "error", title: "First" });
      const listener = vi.fn();
      center.subscribe(listener);
      const before = center.getSnapshot();

      center.notify({ tone: "error", title: "Second" });

      expect(center.getSnapshot()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
    });

    it("shows the first notice waiting, in its first revision, when one on show is dismissed", () => {
      const center = new NoticeCenter({ maxVisible: 2 });
      const first = center.notify({ tone: "error", title: "First" });
      center.notify({ tone: "error", title: "Second" });
      center.notify({ tone: "error", title: "Third" });
      center.notify({ tone: "error", title: "Fourth" });
      const listener = vi.fn();
      center.subscribe(listener);

      center.dismiss(first);

      expect(center.getSnapshot().visible.map((shown) => [shown.notice.title, shown.revision])).toEqual([
        ["Second", 1],
        ["Third", 1],
      ]);
      expect(listener).toHaveBeenCalledTimes(1);
    });

    it("shows the first notice waiting when one on show expires", () => {
      const time = new ManualTime();
      const center = new NoticeCenter({ ...time, maxVisible: 1 });
      center.claimRegion({});
      center.notify({ tone: "info", title: "First" });
      center.notify({ tone: "error", title: "Second" });

      time.advance(6000);

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Second"]);
    });

    it("starts the time of a notice when it comes on show, not while it waited", () => {
      const time = new ManualTime();
      const center = new NoticeCenter({ ...time, maxVisible: 1 });
      center.claimRegion({});
      const first = center.notify({ tone: "error", title: "First" });
      center.notify({ tone: "info", title: "Second" });
      time.advance(60_000);
      expect(time.pendingDelays).toEqual([]);

      center.dismiss(first);

      expect(time.pendingDelays).toEqual([6000]);
      time.advance(5999);
      expect(center.getSnapshot().visible).toHaveLength(1);
      time.advance(1);
      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("never shows a notice that is dismissed while it waits", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      const first = center.notify({ tone: "error", title: "First" });
      const second = center.notify({ tone: "error", title: "Second" });
      center.notify({ tone: "error", title: "Third" });
      const listener = vi.fn();
      center.subscribe(listener);

      center.dismiss(second);
      expect(listener).not.toHaveBeenCalled();
      center.dismiss(first);

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Third"]);
    });

    it("updates a waiting notice in its place when its id is raised again, without showing it sooner", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      const first = center.notify({ tone: "error", title: "First" });
      center.notify({ id: "export", tone: "info", title: "Exporting" });
      center.notify({ tone: "error", title: "Third" });
      const before = center.getSnapshot();

      expect(center.notify({ id: "export", tone: "success", title: "Export ready" })).toBe("export");
      expect(center.getSnapshot()).toBe(before);
      center.dismiss(first);

      expect(center.getSnapshot().visible.map((shown) => [shown.notice.title, shown.revision])).toEqual([
        ["Export ready", 1],
      ]);
    });

    it("never counts an id that is waiting", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      const first = center.notify({ tone: "error", title: "First" });
      center.notify({ id: "notice-2", tone: "error", title: "The product's own" });

      expect(center.notify({ tone: "error", title: "Counted" })).toBe("notice-3");
      center.dismiss(first);

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["The product's own"]);
    });

    it("clears the notices that wait along with those on show", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      center.notify({ tone: "error", title: "First" });
      center.notify({ tone: "error", title: "Second" });

      center.clear();
      expect(center.getSnapshot().visible).toEqual([]);
      const later = center.notify({ tone: "error", title: "Later" });
      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Later"]);
      center.dismiss(later);

      expect(center.getSnapshot().visible).toEqual([]);
    });

    it("shows as many waiting notices as expired together on a late wake-up, in order, each with its whole time", () => {
      const time = new ManualTime();
      const center = new NoticeCenter({ ...time, maxVisible: 2 });
      center.claimRegion({});
      center.notify({ tone: "info", title: "Short", durationMs: 7000 });
      center.notify({ tone: "info", title: "Long", durationMs: 9000 });
      center.notify({ tone: "info", title: "Third" });
      center.notify({ tone: "info", title: "Fourth" });
      center.notify({ tone: "error", title: "Fifth" });
      time.advanceWithoutFiring(20_000);

      time.fireEarly();

      expect(center.getSnapshot().visible.map((shown) => [shown.notice.title, shown.revision])).toEqual([
        ["Third", 1],
        ["Fourth", 1],
      ]);
      expect(time.pendingDelays).toEqual([6000]);
      time.advance(5999);
      expect(center.getSnapshot().visible).toHaveLength(2);
      time.advance(1);
      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Fifth"]);
    });

    it("leaves those waiting as they were when it refuses a notice", () => {
      const center = new NoticeCenter({ maxVisible: 1 });
      const first = center.notify({ tone: "error", title: "First" });
      center.notify({ tone: "error", title: "Second" });

      expect(() => center.notify({ tone: "error", title: " " })).toThrow(RangeError);
      center.dismiss(first);

      expect(center.getSnapshot().visible.map((shown) => shown.notice.title)).toEqual(["Second"]);
    });
  });
});
