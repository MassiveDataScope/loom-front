import { describe, expect, it, vi } from "vitest";
import type { NoticeInit } from "../../../src/core/notice";
import { NoticeCenter } from "../../../src/core/notice-center";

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

  it.each([Number.NaN, Number.POSITIVE_INFINITY])("refuses to be built with the default duration %s", (defaultDurationMs) => {
    expect(() => new NoticeCenter({ defaultDurationMs })).toThrow(RangeError);
  });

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
});
