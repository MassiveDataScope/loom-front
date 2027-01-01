import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../src/core";
import type { JsonColumn } from "../../../src/data/json-column.js";
import type { JsonRow } from "../../../src/data/json-table.js";
import { DEFAULT_MAX_LIVE_ROWS, LiveTable, type FrameSchedule } from "../../../src/data/live-table.js";
import { describeTabularSourceContract } from "../../../src/testing/vitest";

const COLUMNS: readonly JsonColumn[] = [{ name: "id", type: "int64", isNullable: false }];

/** A schedule the test fires by hand: frames wait until `fire`, and a cancelled one never runs. */
class ManualFrames {
  private waiting: { callback: () => void; isCancelled: boolean }[] = [];
  /** How many frames were ever scheduled. */
  scheduled = 0;
  /** How many of them were cancelled. */
  cancelled = 0;

  readonly schedule: FrameSchedule = (callback) => {
    const frame = { callback, isCancelled: false };
    this.waiting.push(frame);
    this.scheduled += 1;
    return () => {
      this.cancelled += 1;
      frame.isCancelled = true;
    };
  };

  /** Runs the frames waiting now, as a repaint would. */
  fire(): void {
    const due = this.waiting;
    this.waiting = [];
    for (const frame of due) if (!frame.isCancelled) frame.callback();
  }
}

/** What the cases build and read, over `COLUMNS`. */
class LiveTables {
  static idRows(from: number, to: number): JsonRow[] {
    return Array.from({ length: to - from }, (_, index) => ({ id: from + index }));
  }

  /** An opened table, with its frames under the test's hand. */
  static opened(maxRows?: number): { table: LiveTable; frames: ManualFrames } {
    const frames = new ManualFrames();
    const table = new LiveTable({ columns: COLUMNS, maxRows, schedule: frames.schedule });
    table.open();
    return { table, frames };
  }

  /** What `table` throws when it is given `rows`. */
  static rejectionOf(table: LiveTable, rows: readonly JsonRow[]): ApiError {
    try {
      table.append(rows);
    } catch (error) {
      if (error instanceof ApiError) return error;
      throw error;
    }
    throw new Error("the rows were accepted");
  }

  /** The ids shown by the published rows, in order. */
  static shownIds(table: LiveTable): string[] {
    return Array.from({ length: table.getSnapshot().rowCount }, (_, row) => table.cell(row, 0).fullText());
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("LiveTable options", () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])("refuses maxRows %s", (maxRows) => {
    expect(() => new LiveTable({ columns: COLUMNS, maxRows, schedule: () => () => {} })).toThrow(RangeError);
  });

  it("keeps 10,000 rows by default", () => {
    expect(DEFAULT_MAX_LIVE_ROWS).toBe(10_000);
    const frames = new ManualFrames();
    const table = new LiveTable({ columns: COLUMNS, schedule: frames.schedule });
    table.open();
    table.append(LiveTables.idRows(0, 10_001));
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 10_000, firstRow: 1 });
  });

  it("waits for the next repaint with requestAnimationFrame when the browser has it", () => {
    const requestFrame = vi.fn(() => 7);
    const cancelFrame = vi.fn();
    vi.stubGlobal("requestAnimationFrame", requestFrame);
    vi.stubGlobal("cancelAnimationFrame", cancelFrame);
    const table = new LiveTable({ columns: COLUMNS });
    table.open();
    const listener = vi.fn();
    table.subscribe(listener);
    table.append(LiveTables.idRows(0, 1));
    expect(requestFrame).toHaveBeenCalledTimes(1);
    table.open();
    expect(cancelFrame).toHaveBeenCalledWith(7);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("waits 16 ms with setTimeout when there is no requestAnimationFrame", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestAnimationFrame", undefined);
    const table = new LiveTable({ columns: COLUMNS });
    table.open();
    const listener = vi.fn();
    table.subscribe(listener);
    table.append(LiveTables.idRows(0, 1));
    vi.advanceTimersByTime(15);
    expect(listener).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(table.getSnapshot().rowCount).toBe(1);
  });
});

describe("LiveTable frames", () => {
  it("never notifies during an append, but schedules one frame and notifies once when it fires", () => {
    const { table, frames } = LiveTables.opened();
    const listener = vi.fn();
    table.subscribe(listener);
    table.append(LiveTables.idRows(0, 2));
    table.append(LiveTables.idRows(2, 3));
    expect(listener).not.toHaveBeenCalled();
    expect(frames.scheduled).toBe(1);
    frames.fire();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 3, completeness: "open" });
  });

  it("keeps readers on the published rows until the frame fires", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    frames.fire();
    const before = table.getSnapshot();
    table.append(LiveTables.idRows(2, 4));
    expect(table.getSnapshot()).toBe(before);
    expect(table.getSnapshot().rowCount).toBe(2);
    expect(LiveTables.shownIds(table)).toEqual(["0", "1"]);
    expect(table.numberAt(1, 0)).toBe(1);
    expect(() => table.cell(2, 0)).toThrow(RangeError);
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["0", "1", "2", "3"]);
  });

  it("schedules nothing for an empty batch, nor for rows that arrive when not open", () => {
    const frames = new ManualFrames();
    const table = new LiveTable({ columns: COLUMNS, schedule: frames.schedule });
    table.append(LiveTables.idRows(0, 2));
    table.open();
    table.append([]);
    expect(frames.scheduled).toBe(0);
    table.close("complete");
    table.append(LiveTables.idRows(0, 2));
    expect(frames.scheduled).toBe(0);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "complete" });
  });
});

describe("LiveTable trimming", () => {
  it("drops the oldest rows past maxRows and counts them in firstRow", () => {
    const { table, frames } = LiveTables.opened(3);
    table.append(LiveTables.idRows(1, 6));
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 3, firstRow: 2 });
    expect(LiveTables.shownIds(table)).toEqual(["3", "4", "5"]);
  });

  it("keeps only the last maxRows of a batch larger than maxRows, without any spread", () => {
    const { table, frames } = LiveTables.opened(10);
    table.append(LiveTables.idRows(0, 200_000));
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 10, firstRow: 199_990 });
    expect(table.numberAt(0, 0)).toBe(199_990);
  });

  it("bounds the rows when no frame fires, a hidden tab, and counts the trimmed ones", () => {
    const { table, frames } = LiveTables.opened(5);
    for (let id = 0; id < 100_000; id += 1) table.append([{ id }]);
    // Nothing public shows rows that wait for a frame, so the bound is read from the private list.
    expect(table["pending"].length).toBeLessThanOrEqual(2 * 5);
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 5, firstRow: 99_995 });
    expect(LiveTables.shownIds(table)).toEqual(["99995", "99996", "99997", "99998", "99999"]);
  });

  it("reports the index of a bad row over every row accepted since open, dropped ones included", () => {
    const { table, frames } = LiveTables.opened(2);
    table.append(LiveTables.idRows(0, 3));
    frames.fire();
    const error = LiveTables.rejectionOf(table, [{ id: 3 }, { id: "x" }]);
    expect(error.code).toBe("invalid_row");
    expect(error.violations.map((violation) => violation.field)).toEqual(["rows[4].id"]);
  });
});

describe("LiveTable while rows wait for a frame", () => {
  it("keeps the published rows and firstRow, even once waiting rows have been trimmed", () => {
    const { table, frames } = LiveTables.opened(3);
    table.append(LiveTables.idRows(0, 4));
    frames.fire();
    const before = table.getSnapshot();
    for (let id = 4; id < 20; id += 1) table.append([{ id }]);
    expect(table.getSnapshot()).toBe(before);
    expect(before).toMatchObject({ rowCount: 3, firstRow: 1 });
    expect(LiveTables.shownIds(table)).toEqual(["1", "2", "3"]);
    expect(table.numberAt(0, 0)).toBe(1);
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 3, firstRow: 17 });
    expect(LiveTables.shownIds(table)).toEqual(["17", "18", "19"]);
  });

  it("numbers a bad row after the rows waiting and the ones trimmed from them", () => {
    const { table } = LiveTables.opened(3);
    table.append(LiveTables.idRows(0, 20));
    expect(LiveTables.rejectionOf(table, [{ id: "x" }]).violations[0]?.field).toBe("rows[20].id");
  });
});

describe("LiveTable with a schedule that calls back at once", () => {
  it("publishes every append, leaving no frame marked as pending", () => {
    const table = new LiveTable({ columns: COLUMNS, schedule: (callback) => (callback(), () => {}) });
    table.open();
    table.append(LiveTables.idRows(0, 1));
    table.append(LiveTables.idRows(1, 2));
    table.append(LiveTables.idRows(2, 3));
    expect(LiveTables.shownIds(table)).toEqual(["0", "1", "2"]);
  });
});

describe("LiveTable listeners that act while being told", () => {
  /** Runs `action` on the next notification only. */
  function onNextChange(table: LiveTable, action: () => void): void {
    const unsubscribe = table.subscribe(() => {
      unsubscribe();
      action();
    });
  }

  it("shows rows appended from a notification on the following frame", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 1));
    onNextChange(table, () => table.append(LiveTables.idRows(1, 2)));
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["0"]);
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["0", "1"]);
  });

  it("shows rows appended from the notification of open", () => {
    const { table, frames } = LiveTables.opened();
    onNextChange(table, () => table.append(LiveTables.idRows(0, 1)));
    table.open();
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["0"]);
  });

  it("opens a new result from the notification of a frame", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    onNextChange(table, () => table.open());
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, firstRow: 0, completeness: "open" });
    table.append(LiveTables.idRows(5, 6));
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["5"]);
  });

  it("closes from the notification of a frame", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    onNextChange(table, () => table.close("complete"));
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 2, completeness: "complete" });
  });

  it("ignores rows appended from the notification of close", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 1));
    onNextChange(table, () => table.append(LiveTables.idRows(1, 2)));
    table.close("complete");
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["0"]);
  });
});

describe("LiveTable with a listener that throws", () => {
  it("reports it and still tells the others", () => {
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const table = new LiveTable({ columns: COLUMNS, schedule: () => () => {} });
    const broken = new Error("broken");
    const later = vi.fn();
    table.subscribe(() => {
      throw broken;
    });
    table.subscribe(later);

    table.open();

    expect(later).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledExactlyOnceWith(broken);
    vi.unstubAllGlobals();
  });
});

describe("LiveTable bad batches", () => {
  it("refuses a batch whole and keeps the table open with its rows", () => {
    const { table, frames } = LiveTables.opened();
    table.append([{ id: 1 }]);
    const listener = vi.fn();
    table.subscribe(listener);
    const error = LiveTables.rejectionOf(table, [{ id: 2 }, { id: "x" }]);
    expect(error.violations.map((violation) => violation.field)).toEqual(["rows[2].id"]);
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 1, completeness: "open" });
    expect(table.getSnapshot().error).toBeUndefined();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("accepts the batches after a bad one, and numbers their rows from where the good ones left off", () => {
    const { table, frames } = LiveTables.opened();
    table.append([{ id: 1 }]);
    LiveTables.rejectionOf(table, [{ id: "x" }]);
    table.append([{ id: 3 }]);
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["1", "3"]);
    expect(LiveTables.rejectionOf(table, [{ id: 4 }, { id: 5 }, { id: "x" }]).violations[0]?.field).toBe("rows[4].id");
  });
});

describe("LiveTable ends and restarts", () => {
  it("gives firstRow before its first result", () => {
    expect(new LiveTable({ columns: COLUMNS }).getSnapshot()).toMatchObject({ firstRow: 0 });
  });

  it.each<[string, (table: LiveTable) => void]>([
    ["open", (table) => table.open()],
    ["close", (table) => table.close("incomplete")],
    ["fail", (table) => table.fail(ApiError.fromNetworkFailure(new Error("offline")))],
    ["reset", (table) => table.reset()],
  ])("cancels the pending frame and publishes at once on %s", (_, end) => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    const listener = vi.fn();
    table.subscribe(listener);
    end(table);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(frames.cancelled).toBe(1);
  });

  it("applies the pending rows at once on close and cancels its frame", () => {
    const { table, frames } = LiveTables.opened();
    const listener = vi.fn();
    table.subscribe(listener);
    table.append(LiveTables.idRows(0, 2));
    table.close("complete");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 2, completeness: "complete" });
    frames.fire();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("applies the pending rows at once on fail, and keeps the error", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    const error = ApiError.fromNetworkFailure(new Error("offline"));
    table.fail(error);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 2, completeness: "failed", error });
    frames.fire();
    expect(table.getSnapshot().rowCount).toBe(2);
  });

  it("counts in firstRow the waiting rows a close trims", () => {
    const { table } = LiveTables.opened(2);
    table.append(LiveTables.idRows(0, 7));
    table.close("complete");
    expect(table.getSnapshot()).toMatchObject({ rowCount: 2, firstRow: 5 });
    expect(LiveTables.shownIds(table)).toEqual(["5", "6"]);
  });

  it("discards the pending rows on open, and a frame never fires for the older result", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    const listener = vi.fn();
    table.subscribe(listener);
    table.open();
    expect(listener).toHaveBeenCalledTimes(1);
    frames.fire();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, firstRow: 0, completeness: "open" });
  });

  it.each<[string, (table: LiveTable) => void]>([
    ["open", (table) => table.open()],
    ["reset", (table) => (table.reset(), table.open())],
  ])("never shows, in the result after %s, the rows that were waiting", (_, restart) => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    restart(table);
    table.append(LiveTables.idRows(7, 8));
    frames.fire();
    expect(LiveTables.shownIds(table)).toEqual(["7"]);
  });

  it("goes idle on reset, discarding the pending rows", () => {
    const { table, frames } = LiveTables.opened();
    table.append(LiveTables.idRows(0, 2));
    table.reset();
    expect(table.columns).toEqual([]);
    expect(table.getSnapshot()).toMatchObject({ rowCount: 0, completeness: "idle" });
    frames.fire();
    expect(table.getSnapshot().completeness).toBe("idle");
  });

  it("numbers rows again from zero after a new open", () => {
    const { table, frames } = LiveTables.opened(2);
    table.append(LiveTables.idRows(0, 4));
    frames.fire();
    table.open();
    table.append(LiveTables.idRows(10, 11));
    frames.fire();
    expect(table.getSnapshot()).toMatchObject({ rowCount: 1, firstRow: 0 });
    expect(LiveTables.rejectionOf(table, [{ id: "x" }]).violations[0]?.field).toBe("rows[1].id");
  });
});

describeTabularSourceContract("LiveTable", (columns) => {
  const table = new LiveTable({ columns, schedule: (callback) => (callback(), () => {}) });
  return {
    source: table,
    open: () => table.open(),
    append: (rows) => table.append(rows),
    close: (reason) => table.close(reason),
  };
});
