import { describe, expect, it, vi } from "vitest";
import { MIN_NOTICE_DURATION_MS, NOTICE_TONES, Notice, type NoticeInit } from "../../../src/core/notice";

describe("Notice.fromInit", () => {
  it("copies the tone, the title, the detail and the action, under the id it is given", () => {
    const action = { label: "Open", onSelect: vi.fn() };
    const notice = Notice.fromInit(
      { tone: "success", title: "Export ready", detail: "42 rows", action },
      "notice-7",
      6000,
    );

    expect(notice).toMatchObject({ id: "notice-7", tone: "success", title: "Export ready", detail: "42 rows", action });
  });

  it("keeps its own frozen copy of the action, so changing the product's object does not change the notice", () => {
    const action = { label: "Open", onSelect: vi.fn() };
    const notice = Notice.fromInit({ tone: "info", title: "Export ready", action }, "notice-1", 6000);

    action.label = "Changed";

    expect(notice.action?.label).toBe("Open");
    expect(Object.isFrozen(notice.action)).toBe(true);
  });

  it.each(["", "   ", "\n\t"])("takes a detail with no text (%j) as no detail at all", (detail) => {
    const notice = Notice.fromInit({ tone: "info", title: "Saved", detail }, "notice-1", 6000);

    expect(notice.detail).toBeUndefined();
  });

  it("leaves the detail and the action undefined when the product gives none", () => {
    const notice = Notice.fromInit({ tone: "info", title: "Saved" }, "notice-1", 6000);

    expect(notice.detail).toBeUndefined();
    expect(notice.action).toBeUndefined();
  });

  it.each(["", "   ", "\n\t"])("refuses the title %j: a notice without text cannot be announced", (title) => {
    expect(() => Notice.fromInit({ tone: "info", title }, "notice-1", 6000)).toThrow(RangeError);
  });

  it("lasts what the product asks for, or the default it is given", () => {
    expect(Notice.fromInit({ tone: "info", title: "Saved", durationMs: 9000 }, "notice-1", 6000).durationMs).toBe(9000);
    expect(Notice.fromInit({ tone: "info", title: "Saved" }, "notice-1", 6000).durationMs).toBe(6000);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])("refuses the duration %s", (durationMs) => {
    expect(() => Notice.fromInit({ tone: "info", title: "Saved", durationMs }, "notice-1", 6000)).toThrow(RangeError);
    expect(() => Notice.fromInit({ tone: "info", title: "Saved" }, "notice-1", durationMs)).toThrow(RangeError);
  });

  it("refuses a tone outside the vocabulary, which only untyped code can pass", () => {
    const init = { tone: "danger", title: "Saved" } as unknown as NoticeInit;

    expect(() => Notice.fromInit(init, "notice-1", 6000)).toThrow(RangeError);
  });

  it("never lasts less than the minimum reading time", () => {
    expect(MIN_NOTICE_DURATION_MS).toBe(5000);
    expect(Notice.fromInit({ tone: "info", title: "Saved", durationMs: 100 }, "notice-1", 6000).durationMs).toBe(5000);
    expect(Notice.fromInit({ tone: "info", title: "Saved" }, "notice-1", 1).durationMs).toBe(5000);
  });
});

describe("Notice", () => {
  it("knows four tones", () => {
    expect(NOTICE_TONES).toEqual(["info", "success", "warning", "error"]);
  });

  it.each([
    ["info", true],
    ["success", true],
    ["warning", false],
    ["error", false],
  ] as const)("a %s notice without an action expires by itself: %s", (tone, expected) => {
    expect(Notice.fromInit({ tone, title: "Saved" }, "notice-1", 6000).isAutoExpiring).toBe(expected);
  });

  it.each(NOTICE_TONES)("a %s notice with an action never expires by itself", (tone) => {
    const action = { label: "Open", onSelect: vi.fn() };
    expect(Notice.fromInit({ tone, title: "Saved", action }, "notice-1", 6000).isAutoExpiring).toBe(false);
  });

  it.each([
    ["info", false],
    ["success", false],
    ["warning", false],
    ["error", true],
  ] as const)("a %s notice is urgent: %s", (tone, expected) => {
    expect(Notice.fromInit({ tone, title: "Saved" }, "notice-1", 6000).isUrgent).toBe(expected);
  });

  it("cannot be changed once built", () => {
    const notice = Notice.fromInit({ tone: "info", title: "Saved" }, "notice-1", 6000);

    expect(Object.isFrozen(notice)).toBe(true);
  });
});
