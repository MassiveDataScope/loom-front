import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { RecordBatch } from "apache-arrow";
import { Held } from "../../support/held";
import { stubJsdomLayout } from "../../support/jsdom-layout";
import { recordBatchOf } from "../../support/test-vectors";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CellFormatter, ResultBuffer } from "../../../src/arrow";
import { createRef } from "react";
import { JsonTable } from "../../../src/data";
import { ResultsGrid, type ResultsGridHandle } from "../../../src/grid";

beforeAll(stubJsdomLayout);

afterEach(cleanup);

function batchOf(start: number, count: number): RecordBatch {
  const ids = BigInt64Array.from({ length: count }, (_, index) => 9007199254740993n + BigInt(start + index));
  const labels = Array.from({ length: count }, (_, index) => (index === 0 ? null : `row-${start + index}`));
  return recordBatchOf({ id: ids, label: labels });
}

function filledBuffer(rows: number): ResultBuffer {
  const buffer = new ResultBuffer();
  const batch = batchOf(0, rows);
  buffer.open(batch.schema);
  buffer.push(batch);
  return buffer;
}

describe("ResultsGrid", () => {
  it("draws its own frame unless its container already draws one", () => {
    const { container, rerender } = render(<ResultsGrid buffer={filledBuffer(3)} status={{ kind: "complete" }} />);
    expect(container.firstElementChild?.getAttribute("data-framed")).toBeNull();
    rerender(<ResultsGrid buffer={filledBuffer(3)} status={{ kind: "complete" }} isFramed={false} />);
    expect(container.firstElementChild?.getAttribute("data-framed")).toBe("false");
  });

  it("exposes total dimensions while rendering only a window of rows", () => {
    const buffer = filledBuffer(5000);
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);

    const grid = screen.getByRole("grid");
    expect(grid.getAttribute("aria-rowcount")).toBe("5001");
    expect(grid.getAttribute("aria-colcount")).toBe("2");
    const rows = within(grid).getAllByRole("row");
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.length).toBeLessThan(60);
  });

  it("heads a column, and titles the detail of its cells, with its label where it has one", () => {
    const source = new JsonTable({ columns: [{ name: "stock_qty", type: "int64", label: "In stock" }] });
    source.open();
    source.append([{ stock_qty: 4 }]);
    render(<ResultsGrid buffer={source} status={{ kind: "complete" }} />);

    expect(screen.getByRole("columnheader").textContent).toContain("In stock");
    expect(screen.getByRole("columnheader").textContent).not.toContain("stock_qty");
    fireEvent.doubleClick(screen.getByRole("gridcell"));
    expect(screen.getByRole("dialog").textContent).toContain("In stock");
    expect(screen.getByRole("dialog").textContent).not.toContain("stock_qty");
  });

  it("shows column names with their Arrow type and exact cell values", () => {
    render(<ResultsGrid buffer={filledBuffer(3)} status={{ kind: "complete" }} />);

    const headers = screen.getAllByRole("columnheader");
    expect(headers[0]?.textContent).toContain("id");
    // The exact type is a tooltip and part of the accessible description, not a second line.
    expect(headers[0]?.getAttribute("title")).toBe("Int64 · not null");
    expect(headers[0]?.getAttribute("aria-description")).toContain("Int64");
    expect(headers[0]?.textContent).not.toContain("Int64");
    expect(screen.getByText("9007199254740994")).toBeTruthy();
    const nullCell = screen.getAllByRole("gridcell").find((cell) => cell.getAttribute("data-kind") === "null");
    expect(nullCell?.textContent).toBe("NULL");
  });

  it("right-aligns magnitudes but not identifiers, which nobody compares by size", () => {
    const batch = recordBatchOf({
      order_id: Int32Array.of(7),
      amount: Float64Array.of(1.5),
      note: ["", "x"].slice(0, 1),
    });
    const buffer = new ResultBuffer();
    buffer.open(batch.schema);
    buffer.push(batch);
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);

    const alignments = screen.getAllByRole("columnheader").map((header) => header.getAttribute("data-align"));
    expect(alignments).toEqual(["start", "end", "start"]);
    const cells = screen.getAllByRole("gridcell");
    expect(cells.map((cell) => cell.getAttribute("data-align"))).toEqual(["start", "end", "start"]);
    // An empty string must not look like NULL or like nothing at all.
    expect(cells[2]?.textContent).toBe('""');
    expect(cells[2]?.getAttribute("data-kind")).toBe("empty");
  });

  it("numbers every row in a gutter that assistive technology skips", () => {
    render(<ResultsGrid buffer={filledBuffer(3)} status={{ kind: "complete" }} />);
    const firstRow = screen.getAllByRole("row")[1];
    expect(firstRow?.querySelector('[aria-hidden="true"]')?.textContent).toBe("1");
    expect(within(firstRow as HTMLElement).getAllByRole("gridcell")).toHaveLength(2);
  });

  it("grows as batches arrive without remounting the grid", () => {
    const buffer = filledBuffer(2);
    render(<ResultsGrid buffer={buffer} status={{ kind: "running" }} />);
    const grid = screen.getByRole("grid");

    act(() => void buffer.push(batchOf(2, 3)));

    expect(screen.getByRole("grid")).toBe(grid);
    expect(grid.getAttribute("aria-rowcount")).toBe("6");
    expect(screen.getByText("row-4")).toBeTruthy();
  });

  it.each([
    ["incomplete", "Partial result"],
    ["truncated", "Row limit reached"],
    ["failed", "Query failed"],
    ["cancelled", "Query cancelled"],
  ] as const)("states unambiguously that a %s result is not the whole answer", (kind, text) => {
    render(<ResultsGrid buffer={filledBuffer(2)} status={{ kind, message: "details here" }} />);
    const status = screen.getByRole("status");
    expect(status.textContent).toContain(text);
    expect(status.textContent).toContain("details here");
  });

  it("distinguishes idle, running without rows and an empty result", () => {
    const empty = new ResultBuffer();
    const view = render(<ResultsGrid buffer={empty} status={{ kind: "idle" }} />);
    expect(screen.getByText("No results yet")).toBeTruthy();
    expect(screen.queryByRole("grid")).toBeNull();

    view.rerender(<ResultsGrid buffer={empty} status={{ kind: "running" }} />);
    expect(screen.getByRole("progressbar")).toBeTruthy();

    act(() => {
      empty.open(batchOf(0, 1).schema);
      empty.close("complete");
    });
    view.rerender(<ResultsGrid buffer={empty} status={{ kind: "complete" }} />);
    expect(screen.getByText("The query returned no rows")).toBeTruthy();
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
  });

  it("offers no local sorting or filtering", () => {
    render(<ResultsGrid buffer={filledBuffer(3)} status={{ kind: "incomplete" }} />);
    for (const header of screen.getAllByRole("columnheader")) expect(header.hasAttribute("aria-sort")).toBe(false);
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("moves a single roving focus with the keyboard", () => {
    render(<ResultsGrid buffer={filledBuffer(50)} status={{ kind: "complete" }} />);
    const tabbable = () => screen.getAllByRole("gridcell").filter((cell) => cell.tabIndex === 0);
    expect(tabbable()).toHaveLength(1);

    const first = tabbable()[0];
    first?.focus();
    fireEvent.keyDown(first as HTMLElement, { key: "ArrowRight" });
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowDown" });

    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute("role")).toBe("gridcell");
    expect(active.getAttribute("aria-colindex")).toBe("2");
    expect(active.parentElement?.getAttribute("aria-rowindex")).toBe("3");
    expect(tabbable()).toHaveLength(1);

    fireEvent.keyDown(active, { key: "Home", ctrlKey: true });
    expect((document.activeElement as HTMLElement).getAttribute("aria-colindex")).toBe("1");
    expect(document.activeElement?.parentElement?.getAttribute("aria-rowindex")).toBe("2");
  });

  it("keeps exactly one tab stop when a new result has fewer columns and rows than the focused cell", () => {
    const wide = recordBatchOf({ a: [1, 2, 3, 4, 5, 6], b: [1, 2, 3, 4, 5, 6], c: [1, 2, 3, 4, 5, 6] });
    const narrow = recordBatchOf({ only: [7] });
    const buffer = new ResultBuffer();
    buffer.open(wide.schema);
    buffer.push(wide);
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);

    const first = screen.getAllByRole("gridcell")[0] as HTMLElement;
    first.focus();
    fireEvent.keyDown(first, { key: "End", ctrlKey: true });
    expect((document.activeElement as HTMLElement).getAttribute("aria-colindex")).toBe("3");

    act(() => {
      buffer.open(narrow.schema);
      buffer.push(narrow);
    });

    const stops = [...screen.getAllByRole("gridcell"), ...screen.getAllByRole("columnheader")].filter(
      (cell) => cell.tabIndex === 0,
    );
    expect(stops).toHaveLength(1);
    expect(() => fireEvent.keyDown(stops[0] as HTMLElement, { key: "Enter" })).not.toThrow();
    expect(() => fireEvent.keyDown(stops[0] as HTMLElement, { key: "c", ctrlKey: true })).not.toThrow();
  });

  it("closes the cell detail when a new result replaces the one it came from", () => {
    const buffer = filledBuffer(3);
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);
    const cell = screen.getAllByRole("gridcell")[0] as HTMLElement;
    cell.focus();
    fireEvent.keyDown(cell, { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeTruthy();

    act(() => buffer.open(batchOf(0, 1).schema));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lets the host add a menu to every header without knowing what it does", () => {
    const seen: string[] = [];
    render(
      <ResultsGrid
        buffer={filledBuffer(3)}
        status={{ kind: "complete" }}
        renderHeaderMenu={(header) => {
          seen.push(`${header.index}:${header.column.name}:${header.column.type.text}:${header.column.type.family}`);
          return <button type="button">Menu for {header.column.name}</button>;
        }}
      />,
    );

    expect(screen.getByRole("button", { name: "Menu for id" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Menu for label" })).toBeTruthy();
    expect(seen).toContain("0:id:Int64:integer");
  });

  it("reveals a column on request and moves the focus to its header", () => {
    const handle = createRef<ResultsGridHandle>();
    render(<ResultsGrid ref={handle} buffer={filledBuffer(3)} status={{ kind: "complete" }} />);

    act(() => handle.current?.revealColumn(1));

    const active = document.activeElement as HTMLElement;
    expect(active.getAttribute("role")).toBe("columnheader");
    expect(active.getAttribute("aria-colindex")).toBe("2");
    expect(() => act(() => handle.current?.revealColumn(99))).not.toThrow();
  });

  it("copies the exact value and shows the full value of a truncated cell", () => {
    const long = "x".repeat(600);
    const batch = recordBatchOf({ note: [long] });
    const buffer = new ResultBuffer();
    buffer.open(batch.schema);
    buffer.push(batch);
    const onCopyCell = vi.fn();
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} onCopyCell={onCopyCell} />);

    const cell = screen.getByRole("gridcell");
    expect(cell.textContent?.length).toBeLessThan(long.length);
    cell.focus();
    fireEvent.keyDown(cell, { key: "c", ctrlKey: true });
    expect(onCopyCell).toHaveBeenCalledWith(long);

    fireEvent.keyDown(cell, { key: "Enter" });
    const detail = screen.getByRole("dialog", { name: "Cell value" });
    expect(within(detail).getByText(long)).toBeTruthy();
    fireEvent.keyDown(detail, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a number in the buffer's locale while the copy and the detail keep the exact text", () => {
    const batch = recordBatchOf({ amount: Float64Array.of(1234.5) });
    const buffer = new ResultBuffer({ formatter: new CellFormatter({ locale: "es-ES" }) });
    buffer.open(batch.schema);
    buffer.push(batch);
    const onCopyCell = vi.fn();
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} onCopyCell={onCopyCell} />);

    const cell = screen.getByRole("gridcell");
    expect(cell.textContent).toBe("1234,5");
    cell.focus();
    fireEvent.keyDown(cell, { key: "c", ctrlKey: true });
    expect(onCopyCell).toHaveBeenCalledWith("1234.5");

    fireEvent.keyDown(cell, { key: "Enter" });
    expect(within(screen.getByRole("dialog", { name: "Cell value" })).getByText("1234.5")).toBeTruthy();
  });
});

describe.each([
  { dir: "ltr", next: "ArrowRight", towardsTheEnd: 40 },
  { dir: "rtl", next: "ArrowLeft", towardsTheEnd: -40 },
])("ResultsGrid in a page that reads $dir", ({ dir, next, towardsTheEnd }) => {
  beforeEach(() => void (document.documentElement.style.direction = dir));
  afterEach(() => document.documentElement.style.removeProperty("direction"));

  const header = () => screen.getAllByRole("columnheader")[0]!;
  const widthOfHeader = () => Number.parseFloat(header().style.inlineSize);

  it("moves to the next column with the arrow that points at it", () => {
    render(<ResultsGrid buffer={filledBuffer(1)} status={{ kind: "complete" }} />);
    const [first, second] = screen.getAllByRole("gridcell");
    first!.focus();

    fireEvent.keyDown(first!, { key: next });

    expect(document.activeElement).toBe(second);
  });

  it("widens a column with the arrow, and the pointer, that go away from its start", () => {
    render(<ResultsGrid buffer={filledBuffer(1)} status={{ kind: "complete" }} />);
    const before = widthOfHeader();

    act(() => header().focus());
    fireEvent.keyDown(header(), { key: next, shiftKey: true });
    expect(widthOfHeader()).toBe(before + 16);

    // jsdom has no pointer events: a mouse event by their name carries the place.
    const point = (type: string, clientX: number) => new MouseEvent(type, { clientX, bubbles: true });
    fireEvent(header().lastElementChild!, point("pointerdown", 300));
    fireEvent(window, point("pointermove", 300 + towardsTheEnd));
    fireEvent(window, point("pointerup", 300 + towardsTheEnd));
    expect(widthOfHeader()).toBe(before + 16 + 40);
  });
});

describe("ResultsGrid says what came of a copy", () => {
  afterEach(() => vi.unstubAllGlobals());

  const withClipboard = (clipboard: unknown) => vi.stubGlobal("navigator", { clipboard });
  const pressCopy = () =>
    act(async () => void fireEvent.keyDown(screen.getAllByRole("gridcell")[0]!, { key: "c", ctrlKey: true }));

  it("says it copied", async () => {
    const writeText = vi.fn(async () => undefined);
    withClipboard({ writeText });
    render(<ResultsGrid buffer={filledBuffer(1)} status={{ kind: "complete" }} />);

    await pressCopy();

    expect(writeText).toHaveBeenCalledOnce();
    expect(screen.getByText("Copied").getAttribute("aria-live")).toBe("polite");
  });

  it.each([
    ["the browser refuses", { writeText: () => Promise.reject(new Error("denied")) }],
    ["there is no clipboard", undefined],
  ])("says it could not copy when %s, by key and from the detail", async (_why, clipboard) => {
    withClipboard(clipboard);
    const onCopyCell = vi.fn();
    const view = (buffer: ResultBuffer) => (
      <ResultsGrid
        buffer={buffer}
        status={{ kind: "complete" }}
        onCopyCell={onCopyCell}
        labels={{ copyFailed: "No se pudo copiar" }}
      />
    );
    const { rerender } = render(view(filledBuffer(1)));

    await pressCopy();
    expect(screen.getByText("No se pudo copiar")).toBeTruthy();

    rerender(view(filledBuffer(1)));
    expect(screen.queryByText("No se pudo copiar")).toBeNull();

    fireEvent.keyDown(screen.getAllByRole("gridcell")[0]!, { key: "Enter" });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Copy" })));
    expect(screen.getByText("No se pudo copiar")).toBeTruthy();
    expect(onCopyCell).toHaveBeenCalledTimes(2);
  });
});

describe("ResultsGrid, asked for another result in the same buffer", () => {
  it("says nothing of a copy from the one before", async () => {
    const copied = new Held<void>();
    vi.stubGlobal("navigator", { clipboard: { writeText: () => copied.promise } });
    const buffer = filledBuffer(1);
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);
    fireEvent.keyDown(screen.getAllByRole("gridcell")[0]!, { key: "c", ctrlKey: true });

    act(() => {
      const next = batchOf(5, 1);
      buffer.reset();
      buffer.open(next.schema);
      buffer.push(next);
    });
    await act(async () => copied.resolve());

    expect(screen.queryByText("Copied")).toBeNull();
    vi.unstubAllGlobals();
  });
});

describe("ResultsGrid reads completeness from the buffer it shows (architecture review)", () => {
  it("says the memory budget stopped the result, whatever status the host passes", () => {
    const buffer = new ResultBuffer({ budgetBytes: 1 });
    const batch = batchOf(0, 3);
    buffer.open(batch.schema);
    buffer.push(batch);
    render(<ResultsGrid buffer={buffer} status={{ kind: "failed", message: "over_budget" }} />);

    const notice = screen.getByRole("status");
    expect(notice.getAttribute("data-kind")).toBe("over_budget");
    expect(notice.textContent).toContain("Memory limit reached");
  });

  it("never shows an incomplete buffer as a complete answer", () => {
    const buffer = filledBuffer(3);
    act(() => buffer.close("incomplete"));
    render(<ResultsGrid buffer={buffer} status={{ kind: "complete" }} />);

    expect(screen.getByRole("status").getAttribute("data-kind")).toBe("incomplete");
  });

  it("keeps the host's status when the buffer has nothing to add", () => {
    const buffer = filledBuffer(3);
    act(() => buffer.close("incomplete"));
    render(<ResultsGrid buffer={buffer} status={{ kind: "cancelled" }} />);

    expect(screen.getByRole("status").getAttribute("data-kind")).toBe("cancelled");
  });
});
