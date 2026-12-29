import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { JsonColumn, JsonRow } from "../../../src/data";
import { LiveTable } from "../../../src/data/live-table.js";
import { ResultsGrid, type ResultsGridHandle } from "../../../src/grid";
import { stubJsdomLayout } from "../../support/jsdom-layout";

beforeAll(stubJsdomLayout);
afterEach(cleanup);

const COLUMNS: readonly JsonColumn[] = [
  { name: "id", type: "int64", isNullable: false },
  { name: "tag", type: "utf8" },
];
const MAX_ROWS = 100;
const ROW_HEIGHT = 28;

/** A live table under a grid, with its frames and the grid's scroll offset under the test's hand. */
class LiveGrid {
  private frames: (() => void)[] = [];
  private next = 0;
  readonly table = new LiveTable({
    columns: COLUMNS,
    maxRows: MAX_ROWS,
    schedule: (callback) => {
      this.frames.push(callback);
      return () => undefined;
    },
  });
  readonly handle = createRef<ResultsGridHandle>();

  constructor(rows = MAX_ROWS, isFollowing = false) {
    this.table.open();
    this.table.append(this.rows(rows));
    this.fire();
    render(
      <ResultsGrid ref={this.handle} buffer={this.table} status={{ kind: "running" }} isFollowing={isFollowing} />,
    );
    // jsdom has no layout: the content is as tall as its rows, which the grid writes on its canvas.
    Object.defineProperty(this.grid, "scrollHeight", {
      configurable: true,
      get: () => Number.parseFloat((this.grid.firstElementChild as HTMLElement).style.blockSize),
    });
  }

  /** The offset that shows the newest row. */
  get end(): number {
    return this.grid.scrollHeight - this.grid.clientHeight;
  }

  get grid(): HTMLElement {
    return screen.getByRole("grid");
  }

  rows(count: number): JsonRow[] {
    return Array.from({ length: count }, () => {
      const id = this.next++;
      return { id, tag: `tag-${id}` };
    });
  }

  /** Appends `count` rows and shows them, as a repaint would. */
  append(count: number): void {
    act(() => {
      this.table.append(this.rows(count));
      this.fire();
    });
  }

  private fire(): void {
    const due = this.frames;
    this.frames = [];
    for (const frame of due) frame();
  }

  /** The cell that reads `text`, wherever its row is now. */
  cell(text: string): HTMLElement {
    return screen.getByText(text, { selector: "[role=gridcell]" });
  }

  focus(text: string): HTMLElement {
    const cell = this.cell(text);
    act(() => cell.focus());
    return cell;
  }

  tabStop(): HTMLElement {
    const stops = this.grid.querySelectorAll<HTMLElement>('[tabindex="0"][data-row]');
    expect(stops).toHaveLength(1);
    return stops[0] as HTMLElement;
  }

  scrollTo(top: number): void {
    Object.defineProperty(this.grid, "scrollTop", { configurable: true, writable: true, value: top });
    act(() => void fireEvent.scroll(this.grid));
  }

  margins(): string[] {
    return [...this.grid.querySelectorAll('[role="row"] > [aria-hidden="true"]:first-child')]
      .map((gutter) => gutter.textContent ?? "")
      .filter(Boolean);
  }
}

describe("ResultsGrid over a live table that drops its oldest rows", () => {
  it("keeps the tab stop and DOM focus on the same row", () => {
    const live = new LiveGrid();
    const cell = live.focus("tag-8");

    live.append(3);

    expect(document.activeElement).toBe(cell);
    expect(cell.textContent).toBe("tag-8");
    expect(cell.getAttribute("data-row")).toBe("5");
    expect(live.tabStop()).toBe(cell);
  });

  it("keeps a focused row that virtualization would not render", () => {
    const live = new LiveGrid();
    const cell = live.focus("tag-2");
    live.scrollTo(60 * ROW_HEIGHT);

    live.append(1);

    expect(document.activeElement).toBe(cell);
    expect(cell.getAttribute("data-row")).toBe("1");
  });

  it("moves DOM focus to the oldest row, same column, when the focused row leaves", () => {
    const live = new LiveGrid();
    live.focus("tag-1");

    live.append(5);

    expect(document.activeElement).toBe(live.cell("tag-5"));
    expect(live.tabStop()).toBe(document.activeElement);

    live.append(2);

    expect(document.activeElement).toBe(live.cell("tag-7"));
  });

  it("moves the tab stop, without taking focus, when the grid did not have it", () => {
    const live = new LiveGrid();

    live.append(5);

    expect(live.tabStop().textContent).toBe("5");
    expect(document.activeElement).toBe(document.body);
  });

  it("leaves a focused header where it is", () => {
    const live = new LiveGrid();
    act(() => live.handle.current?.revealColumn(1));
    const header = screen.getAllByRole("columnheader")[1];
    expect(document.activeElement).toBe(header);

    live.append(5);

    expect(document.activeElement).toBe(header);
    expect(live.tabStop()).toBe(header);
  });

  it.each([
    { top: 10 * ROW_HEIGHT, appended: 3, expected: 7 * ROW_HEIGHT },
    { top: 40, appended: 5, expected: 0 },
    { top: 0, appended: 5, expected: 0 },
  ])("scrolls from $top to $expected when $appended rows leave", ({ top, appended, expected }) => {
    const live = new LiveGrid();
    live.scrollTo(top);

    live.append(appended);

    expect(live.grid.scrollTop).toBe(expected);
  });

  it("does not scroll while rows are only appended at the end", () => {
    const live = new LiveGrid(50);
    live.scrollTo(10 * ROW_HEIGHT);

    live.append(20);

    expect(live.grid.scrollTop).toBe(10 * ROW_HEIGHT);
  });

  it("renders the rows now in view without waiting for the scroll event", () => {
    const live = new LiveGrid();
    live.scrollTo(50 * ROW_HEIGHT);

    live.append(30);

    expect(live.grid.scrollTop).toBe(20 * ROW_HEIGHT);
    expect(live.cell("tag-50").getAttribute("data-row")).toBe("20");
    expect(live.cell("tag-59")).toBeTruthy();
  });

  it("numbers the margin by the place in the result and ARIA by the rows held", () => {
    const live = new LiveGrid();

    live.append(5);

    expect(live.margins()[0]).toBe("6");
    expect(live.cell("tag-5").closest('[role="row"]')?.getAttribute("aria-rowindex")).toBe("2");
    expect(live.grid.getAttribute("aria-rowcount")).toBe(String(MAX_ROWS + 1));
  });

  it("returns focus from a detail to its row, wherever it is now", () => {
    const live = new LiveGrid();
    fireEvent.doubleClick(live.cell("tag-8"));

    live.append(3);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(document.activeElement).toBe(live.cell("tag-8"));
  });

  it("returns to the cell opened by keyboard, though older rows left meanwhile", () => {
    const live = new LiveGrid();
    live.focus("tag-7");
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowDown" });
    fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });

    live.append(3);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    expect(document.activeElement).toBe(live.cell("tag-8"));
  });

  it("keeps the detail of a row that has left, then focuses the oldest row", () => {
    const live = new LiveGrid();
    live.focus("tag-1");
    fireEvent.keyDown(document.activeElement as Element, { key: "Enter" });

    live.append(5);

    expect(screen.getByRole("dialog").textContent).toContain("tag-1");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(document.activeElement).toBe(live.cell("tag-5"));
  });

  it("starts over with a new result, shifting nothing", () => {
    const live = new LiveGrid();
    live.append(20);
    live.focus("tag-28");
    fireEvent.doubleClick(live.cell("tag-28"));
    live.scrollTo(10 * ROW_HEIGHT);

    act(() => live.table.open());
    live.append(30);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(live.tabStop().getAttribute("data-row")).toBe("0");
    expect(live.margins()[0]).toBe("1");
    expect(live.grid.scrollTop).toBe(10 * ROW_HEIGHT);
  });
});

describe("ResultsGrid that follows the newest rows", () => {
  it.each([
    { state: "still filling", rows: 50 },
    { state: "dropping its oldest rows", rows: MAX_ROWS },
  ])("stays at the end while the table is $state", ({ rows }) => {
    const live = new LiveGrid(rows, true);
    live.scrollTo(live.end);

    live.append(20);

    expect(live.grid.scrollTop).toBe(live.end);
    expect(live.cell(`tag-${rows + 19}`)).toBeTruthy();
  });

  it("follows from the first rows, before they fill the grid", () => {
    const live = new LiveGrid(2, true);
    live.scrollTo(0);

    live.append(40);

    expect(live.grid.scrollTop).toBe(live.end);
  });

  it("leaves alone a person who scrolled back, by however little", () => {
    const live = new LiveGrid(50, true);
    const top = live.end - 5;
    live.scrollTo(top);

    live.append(20);

    expect(live.grid.scrollTop).toBe(top);
  });

  it("does not take away the row a person is on, and follows again once they scroll past it to the end", () => {
    const live = new LiveGrid(50, true);
    live.scrollTo(live.end);
    live.focus("tag-48");
    const top = live.end;

    live.append(20);
    expect(live.grid.scrollTop).toBe(top);

    live.scrollTo(live.end);
    live.append(20);
    expect(live.grid.scrollTop).toBe(live.end);
  });

  it("stays put unless it is asked to follow", () => {
    const live = new LiveGrid(50);
    const top = live.end;
    live.scrollTo(top);

    live.append(20);

    expect(live.grid.scrollTop).toBe(top);
  });
});

describe("the width a column starts with", () => {
  it("gives a timestamp more room than the rest, and resizes it from there", () => {
    const table = new LiveTable({
      columns: [
        { name: "id", type: "int64" },
        { name: "at", type: "timestamp" },
      ],
    });
    table.open();
    render(<ResultsGrid buffer={table} status={{ kind: "running" }} />);
    const [id, at] = screen.getAllByRole("columnheader") as [HTMLElement, HTMLElement];
    expect(id.style.inlineSize).toBe("160px");
    expect(at.style.inlineSize).toBe("224px");

    fireEvent.focus(at);
    fireEvent.keyDown(at, { key: "ArrowRight", shiftKey: true });
    expect(screen.getAllByRole("columnheader")[1]?.style.inlineSize).toBe("240px");
  });
});
