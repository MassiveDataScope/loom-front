import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AreaChart, LineChart, RangeChart, type LineChartProps, type RangeChartProps } from "../../../src/charts";
import type { PlotContent, PlotScales } from "../../../src/charts/engine/canvas-plot";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../../../src/data";
import { Dialog } from "../../../src/ui";
import { JsdomDialog } from "../../support/jsdom-dialog";
import { stubJsdomLayout } from "../../support/jsdom-layout";

const drawn = vi.hoisted(() => ({ contents: [] as PlotContent[] }));

/** jsdom has no canvas: the drawing is recorded, and x and y map to themselves. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    private readonly onScales: (scales: PlotScales) => void;
    constructor(_host: HTMLElement, _label: string, onScales: (scales: PlotScales) => void) {
      this.onScales = onScales;
    }
    clear() {}
    draw(content: PlotContent) {
      drawn.contents.push(content);
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 200 });
    }
    destroy() {}
  },
}));

const COLUMNS: readonly JsonColumn[] = [
  { name: "step", type: "int64" },
  { name: "a", type: "float64" },
  { name: "low", type: "float64" },
  { name: "high", type: "float64" },
];
/** Every ten steps from 0 to 100; `a` is the step itself. */
const ROWS: readonly JsonRow[] = Array.from({ length: 11 }, (_, at) => ({
  step: at * 10,
  a: at * 10,
  low: at * 10 - 1,
  high: at * 10 + 1,
}));
const SERIES = [{ column: "a", label: "Alpha" }];

const mouse = { pointerType: "mouse", pointerId: 1, button: 0 };

/** The rows and the charts under test. */
class Readings {
  static table(rows: readonly JsonRow[] = ROWS) {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append(rows);
    table.close("complete");
    return table;
  }

  /** A source that takes rows while it is on screen, a few of them to begin with. */
  static live(held: number) {
    let frame: () => void = () => {};
    const table = new LiveTable({
      columns: COLUMNS,
      maxRows: 100,
      schedule: (callback) => {
        frame = callback;
        return () => {};
      },
    });
    table.open();
    const append = (rows: readonly JsonRow[]) => {
      act(() => {
        table.append(rows);
        frame();
      });
    };
    append(ROWS.slice(0, held));
    return { table, arrive: () => append(ROWS.slice(held)) };
  }

  static line(props: Partial<LineChartProps> = {}, source: TabularSource = Readings.table()) {
    return <LineChart source={source} label="Readings" x="step" series={SERIES} {...props} />;
  }

  static range(props: Partial<RangeChartProps> = {}) {
    return (
      <RangeChart source={Readings.table()} label="Readings" x="step" typical="a" min="low" max="high" {...props} />
    );
  }
}

/** The chart on screen, as a person reads it and acts on it. */
class Screen {
  static plot() {
    return screen.getByRole("application", { name: "Readings" });
  }

  static latest() {
    return drawn.contents.at(-1)!;
  }

  static points() {
    return Screen.latest()
      .lines(800)[0]!
      .points.map(({ x, y }) => [x, y]);
  }

  static announced() {
    return screen.getByTestId("chart-announcement").textContent;
  }

  static detail() {
    return screen.queryByTestId("chart-detail");
  }

  static mark() {
    return Screen.plot().querySelector<HTMLElement>("[data-span-mark]");
  }

  static showAll() {
    return screen.queryByRole("button", { name: "Show all" });
  }

  static press(key: string, shiftKey = false) {
    return fireEvent.keyDown(Screen.plot(), { key, shiftKey });
  }

  static extend(key: string) {
    return Screen.press(key, true);
  }

  static down(clientX: number, more: object = {}) {
    fireEvent.pointerDown(Screen.plot(), { ...mouse, clientX, ...more });
  }

  static move(clientX: number, more: object = {}) {
    fireEvent.pointerMove(Screen.plot(), { ...mouse, clientX, ...more });
  }

  /** A browser clicks after every release, a drag's too. */
  static up(clientX: number) {
    fireEvent.pointerUp(Screen.plot(), { ...mouse, clientX });
    fireEvent.click(Screen.plot(), { clientX });
  }

  static drag(from: number, to: number) {
    Screen.down(from);
    Screen.move(to);
    Screen.up(to);
  }
}

beforeEach(() => {
  drawn.contents.length = 0;
  stubJsdomLayout();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("a chart with a span", () => {
  it("draws the span alone, cut at its edges, with y as for all the rows", () => {
    const view = render(Readings.line());
    const whole = Screen.latest().y;

    view.rerender(Readings.line({ span: { from: 25, to: 45 } }));

    expect(Screen.latest().x).toEqual([25, 45]);
    expect(Screen.latest().y).toEqual(whole);
    expect(Screen.points()).toEqual([
      [25, 25],
      [30, 30],
      [40, 40],
      [45, 45],
    ]);
  });

  it("reduces points inside the span, so that looking closer shows detail", () => {
    const rows = Array.from({ length: 5000 }, (_, step) => ({ step, a: step % 7, low: 0, high: 9 }));
    const source = Readings.table(rows);
    const view = render(Readings.line({}, source));
    const inside = () =>
      Screen.latest()
        .lines(100)[0]!
        .points.filter(({ x }) => x >= 1000 && x <= 1100).length;
    const before = inside();

    view.rerender(Readings.line({ span: { from: 1000, to: 1100 } }, source));

    expect(before).toBeLessThan(20);
    expect(inside()).toBeGreaterThan(90);
  });

  it("does the same for an area and for a range with its band", () => {
    render(
      <AreaChart source={Readings.table()} label="Readings" x="step" series={SERIES} span={{ from: 25, to: 45 }} />,
    );
    expect(Screen.latest().x).toEqual([25, 45]);
    expect(Screen.latest().y).toEqual([0, 100]);
    cleanup();

    const view = render(Readings.range());
    const whole = Screen.latest().y;
    view.rerender(Readings.range({ span: { from: 2, to: 8 } }));

    expect(Screen.latest().y).toEqual(whole);
    expect(Screen.points()).toEqual([
      [2, 2],
      [8, 8],
    ]);
    expect(Screen.latest().bands!(800)[0]!.points.map(({ x, low, high }) => [x, low, high])).toEqual([
      [2, 1, 3],
      [8, 7, 9],
    ]);
  });

  it("draws the same without a way to change it, and offers none", () => {
    render(Readings.line({ span: { from: 25, to: 45 } }));

    expect(Screen.latest().x).toEqual([25, 45]);
    expect(Screen.showAll()).toBeNull();
    Screen.drag(30, 40);
    expect(Screen.mark()).toBeNull();
    expect(Screen.plot().hasAttribute("data-draggable")).toBe(false);
  });

  it("refuses a span that is not one", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(() => render(Readings.line({ span: { from: 5, to: 5 } }))).toThrow(RangeError);
    expect(() => render(Readings.range({ span: { from: 0, to: Number.NaN } }))).toThrow(RangeError);
  });

  it("walks only its points, while the table keeps every row", () => {
    render(Readings.line({ span: { from: 25, to: 45 } }));

    Screen.press("Home");
    expect(Screen.announced()).toBe("step 30. Alpha: 30");
    Screen.press("End");
    expect(Screen.announced()).toBe("step 40. Alpha: 40");
    Screen.press("ArrowRight");
    expect(Screen.announced()).toBe("step 40. Alpha: 40");
  });

  it("says when it holds no point, with the way out at hand and lines crossing it still drawn", () => {
    const onSpanChange = vi.fn();
    render(Readings.line({ span: { from: 42, to: 48 }, onSpanChange }));

    expect(screen.getByText("No points in this span").getAttribute("data-picture")).toBe("note");
    expect(Screen.points()).toEqual([
      [42, 42],
      [48, 48],
    ]);
    Screen.press("ArrowRight");
    fireEvent.click(Screen.plot(), { clientX: 45 });
    Screen.move(45);
    expect(Screen.detail()).toBeNull();

    fireEvent.click(Screen.showAll()!);
    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("gives the focus back to the chart when the way out goes", () => {
    const onSpanChange = vi.fn();
    const view = render(Readings.line({ span: { from: 20, to: 60 }, onSpanChange }));
    Screen.showAll()!.focus();

    view.rerender(Readings.line({ span: null, onSpanChange }));

    expect(Screen.showAll()).toBeNull();
    expect(document.activeElement).toBe(Screen.plot());
  });

  it("keeps it while a live source receives rows", () => {
    const { table, arrive } = Readings.live(5);
    render(Readings.line({ span: { from: 25, to: 65 } }, table));

    arrive();

    expect(Screen.latest().x).toEqual([25, 65]);
    expect(Screen.points().map(([x]) => x)).toEqual([25, 30, 40, 50, 60, 65]);
  });
});

describe("a span marked with the mouse", () => {
  it("marks while dragging and is chosen on release, selecting nothing", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));

    Screen.down(20);
    Screen.move(60);
    expect(Screen.mark()!.style.left).toBe("20px");
    expect(Screen.mark()!.style.width).toBe("40px");
    expect(Screen.detail()).toBeNull();
    Screen.up(60);

    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 20, to: 60 });
    expect(onSelect).not.toHaveBeenCalled();
    expect(Screen.mark()).toBeNull();
    fireEvent.click(Screen.plot(), { clientX: 30 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("takes less than 4 px for a click, which selects as ever", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));

    Screen.drag(30, 33);

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith({ kind: "row", series: "a", row: 3 });
  });

  it("chooses nothing when the drag comes back to where it began", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));

    Screen.down(30);
    Screen.move(60);
    Screen.move(31);
    Screen.up(31);

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    ["past the right end", 30, 500, { from: 30, to: 100 }],
    ["past the left end", 30, -500, { from: 0, to: 30 }],
  ])("stops at what is drawn when it ends %s", (_, from, to, span) => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));

    Screen.drag(from, to);

    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith(span);
  });

  it("is dropped when the pointer is taken away", () => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));

    Screen.down(20);
    Screen.move(60);
    fireEvent.pointerCancel(Screen.plot(), mouse);

    expect(Screen.mark()).toBeNull();
    fireEvent.pointerUp(Screen.plot(), { ...mouse, clientX: 60 });
    expect(onSpanChange).not.toHaveBeenCalled();
  });

  it("is dropped with Escape, which a dialog around the chart does not take", () => {
    JsdomDialog.install();
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    const onClose = vi.fn();
    render(
      <Dialog open titleId="title" onClose={onClose}>
        {Readings.line({ onSpanChange, onSelect })}
      </Dialog>,
    );

    Screen.down(20);
    Screen.move(60);
    expect(Screen.press("Escape")).toBe(false);
    Screen.up(60);

    expect(onClose).not.toHaveBeenCalled();
    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(Screen.mark()).toBeNull();
    Screen.press("Escape");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a finger", { pointerType: "touch" }],
    ["another button", { button: 2 }],
  ])("is not marked by %s", (_, how) => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));

    Screen.down(20, how);
    Screen.move(60, how);
    fireEvent.pointerUp(Screen.plot(), { ...mouse, ...how, clientX: 60 });

    expect(Screen.mark()).toBeNull();
    expect(onSpanChange).not.toHaveBeenCalled();
  });

  it("is chosen over rows that arrive half way", () => {
    const { table, arrive } = Readings.live(6);
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }, table));

    Screen.down(20);
    Screen.move(40);
    arrive();
    Screen.up(80);

    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 20, to: 80 });
  });
});

describe("a span marked with the keyboard", () => {
  it("extends with Shift from the point read, is said, and Enter chooses it", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));

    Screen.press("ArrowRight");
    Screen.press("ArrowRight");
    Screen.press("Shift", true);
    Screen.extend("ArrowRight");
    Screen.extend("ArrowRight");

    expect(Screen.announced()).toBe("From 10 to 30");
    expect(Screen.mark()!.style.left).toBe("10px");
    expect(Screen.mark()!.style.width).toBe("20px");
    Screen.press("Enter");
    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 10, to: 30 });
    expect(onSelect).not.toHaveBeenCalled();
    expect(Screen.mark()).toBeNull();
  });

  it("extends to either end with Home and End", () => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));
    Screen.press("Home");
    Screen.press("ArrowRight");

    Screen.extend("End");
    expect(Screen.announced()).toBe("From 10 to 100");
    Screen.extend("Home");
    expect(Screen.announced()).toBe("From 0 to 10");
    Screen.press("Enter");

    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 0, to: 10 });
  });

  it("is dropped with Escape, which keeps the point and a dialog around it open", () => {
    JsdomDialog.install();
    const onSpanChange = vi.fn();
    const onClose = vi.fn();
    render(
      <Dialog open titleId="title" onClose={onClose}>
        {Readings.line({ onSpanChange })}
      </Dialog>,
    );
    Screen.press("Home");
    Screen.extend("ArrowRight");

    Screen.press("Escape");

    expect(Screen.mark()).toBeNull();
    expect(Screen.detail()).not.toBeNull();
    expect(Screen.announced()).toBe("");
    expect(onClose).not.toHaveBeenCalled();
    Screen.press("Escape");
    expect(Screen.detail()).toBeNull();
    expect(onSpanChange).not.toHaveBeenCalled();
  });

  it("is dropped by a key without Shift, and Enter then selects", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));
    Screen.press("Home");
    Screen.extend("ArrowRight");

    Screen.press("ArrowRight");
    Screen.press("Enter");

    expect(Screen.mark()).toBeNull();
    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledExactlyOnceWith({ kind: "row", series: "a", row: 2 });
  });

  it("is no span while it is back where it began", () => {
    const onSpanChange = vi.fn();
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange, onSelect }));
    Screen.press("Home");
    Screen.extend("ArrowRight");
    Screen.extend("ArrowLeft");

    Screen.press("Enter");

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("says how in the hint, and leaves Shift as it was without a way to change the span", () => {
    render(Readings.line({ onSpanChange: vi.fn() }));
    expect(Screen.plot().getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText(/Shift with Left, Right, Home or End marks a span/)).toBeDefined();
    cleanup();

    render(Readings.line());
    Screen.press("Home");
    Screen.extend("ArrowRight");

    expect(screen.queryByText(/marks a span/)).toBeNull();
    expect(Screen.announced()).toBe("step 10. Alpha: 10");
    expect(Screen.mark()).toBeNull();
  });
});

describe("a point being read when the span changes", () => {
  /** One table for every render, as a product holds its own. */
  const source = Readings.table();
  const active = () => Screen.plot().querySelector('[data-marker="active"]');

  it("is read no more once it is outside, with no detail or mark, and the keys start over", () => {
    const view = render(Readings.line({}, source));
    Screen.press("Home");
    Screen.press("ArrowRight");

    view.rerender(Readings.line({ span: { from: 50, to: 60 } }, source));

    expect(Screen.detail()).toBeNull();
    expect(active()).toBeNull();
    Screen.press("ArrowRight");
    expect(Screen.announced()).toBe("step 50. Alpha: 50");
  });

  it("is read again when all of it is back", () => {
    const view = render(Readings.line({}, source));
    Screen.press("End");
    view.rerender(Readings.line({ span: { from: 50, to: 60 } }, source));

    view.rerender(Readings.line({ span: null }, source));

    expect(Screen.detail()!.textContent).toContain("100");
  });

  it("still goes to the first one when its row leaves a live source", () => {
    let frame: () => void = () => {};
    const table = new LiveTable({
      columns: COLUMNS,
      maxRows: 3,
      schedule: (callback) => {
        frame = callback;
        return () => {};
      },
    });
    table.open();
    table.append(ROWS.slice(0, 3));
    act(() => frame());
    render(Readings.line({ span: { from: 0, to: 100 } }, table));
    Screen.press("Home");

    act(() => {
      table.append(ROWS.slice(3, 4));
      frame();
    });

    expect(Screen.detail()!.textContent).toContain("10");
    expect(active()).not.toBeNull();
  });

  it("drops an extension whose start is left outside", () => {
    const onSpanChange = vi.fn();
    const view = render(Readings.line({ onSpanChange }, source));
    Screen.press("Home");
    Screen.extend("ArrowRight");

    view.rerender(Readings.line({ onSpanChange, span: { from: 50, to: 70 } }, source));

    expect(Screen.mark()).toBeNull();
    Screen.extend("ArrowRight");
    Screen.extend("ArrowRight");
    expect(Screen.announced()).toBe("From 50 to 60");
    view.rerender(Readings.line({ onSpanChange, span: null }, source));
    Screen.press("Enter");
    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 50, to: 60 });
  });
});

describe("a drag with another pointer about", () => {
  const other = { pointerId: 2 };

  it("moves, ends and is dropped only by the pointer that began it", () => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));
    Screen.down(20);
    Screen.move(60);

    Screen.down(70, other);
    Screen.move(90, other);
    fireEvent.pointerUp(Screen.plot(), { ...mouse, ...other, clientX: 90 });
    fireEvent.pointerCancel(Screen.plot(), { ...mouse, ...other });
    fireEvent.lostPointerCapture(Screen.plot(), { ...mouse, ...other });

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(Screen.mark()!.style.width).toBe("40px");
    Screen.up(60);
    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 20, to: 60 });
  });

  it("does not end when another button is let go", () => {
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }));
    Screen.down(20);
    Screen.move(60);

    fireEvent.pointerUp(Screen.plot(), { ...mouse, button: 2, clientX: 60 });

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(Screen.mark()).not.toBeNull();
  });
});

describe("the tap after a drag that was dropped", () => {
  const finger = { pointerType: "touch", pointerId: 7 };
  const tap = () => {
    Screen.down(30, finger);
    fireEvent.pointerUp(Screen.plot(), { ...mouse, ...finger, clientX: 30 });
    fireEvent.click(Screen.plot(), { clientX: 30 });
  };
  const marked = () => {
    const onSelect = vi.fn();
    render(Readings.line({ onSpanChange: vi.fn(), onSelect }));
    Screen.down(20);
    Screen.move(60);
    return onSelect;
  };

  it("selects after the pointer was taken away", () => {
    const onSelect = marked();
    fireEvent.pointerCancel(Screen.plot(), mouse);

    tap();

    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("selects after Escape, whose own release selects nothing", () => {
    const onSelect = marked();
    Screen.press("Escape");

    Screen.up(60);
    expect(onSelect).not.toHaveBeenCalled();
    tap();
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("selects when the release after Escape made no click", () => {
    const onSelect = marked();
    Screen.press("Escape");
    fireEvent.pointerUp(Screen.plot(), { ...mouse, clientX: 60 });

    tap();

    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("a drag whose ground goes from under it", () => {
  /** A table whose x runs where the first one does not. */
  const elsewhere = () => Readings.table(ROWS.map((row, at) => ({ ...row, step: 1000 + at * 10 })));

  /** A drag from 20, marking, over one table and with a chart that selects. */
  const marking = () => {
    const source = Readings.table();
    const spies = { onSpanChange: vi.fn(), onSelect: vi.fn() };
    const view = render(Readings.line(spies, source));
    Screen.down(20);
    Screen.move(60);
    return { ...spies, view, source };
  };

  it("is dropped when where it began is no longer drawn, its click with it", () => {
    const { view, onSpanChange, onSelect } = marking();

    view.rerender(Readings.line({ onSpanChange, onSelect }, elsewhere()));

    expect(Screen.mark()).toBeNull();
    Screen.up(1060);
    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(Screen.plot(), { clientX: 1060 });
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("is dropped all the same when that happens before it marks", () => {
    const source = Readings.table();
    const spies = { onSpanChange: vi.fn(), onSelect: vi.fn() };
    const view = render(Readings.line(spies, source));
    Screen.down(20);

    view.rerender(Readings.line(spies, elsewhere()));
    Screen.move(1060);
    Screen.up(1060);

    expect(Screen.mark()).toBeNull();
    expect(spies.onSpanChange).not.toHaveBeenCalled();
    expect(spies.onSelect).not.toHaveBeenCalled();
  });

  it("is dropped when the rows it began on leave a live source", () => {
    let frame: () => void = () => {};
    const table = new LiveTable({
      columns: COLUMNS,
      maxRows: 6,
      schedule: (callback) => {
        frame = callback;
        return () => {};
      },
    });
    table.open();
    table.append(ROWS.slice(0, 6));
    act(() => frame());
    const onSpanChange = vi.fn();
    render(Readings.line({ onSpanChange }, table));
    Screen.down(10);
    Screen.move(50);

    act(() => {
      table.append(ROWS.slice(6, 9));
      frame();
    });

    expect(Screen.mark()).toBeNull();
    Screen.up(50);
    expect(onSpanChange).not.toHaveBeenCalled();
  });

  it("goes on over another table that still draws where it began", () => {
    const { view, onSpanChange, onSelect } = marking();

    view.rerender(Readings.line({ onSpanChange, onSelect }, Readings.table()));
    Screen.up(80);

    expect(onSpanChange).toHaveBeenCalledExactlyOnceWith({ from: 20, to: 80 });
  });

  it("is dropped when nothing may change the span any more, and the chart reads and selects as ever", () => {
    const { view, source, onSelect } = marking();

    view.rerender(Readings.line({ onSelect }, source));

    expect(Screen.mark()).toBeNull();
    Screen.up(60);
    expect(onSelect).not.toHaveBeenCalled();
    Screen.move(30);
    expect(Screen.detail()).not.toBeNull();
    Screen.down(30);
    Screen.up(30);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("is dropped by two buttons at once, when the second button is let go first", () => {
    const { onSpanChange, onSelect } = marking();

    Screen.move(60, { button: 2, buttons: 3 });
    expect(Screen.mark()).toBeNull();
    Screen.move(60, { button: 2, buttons: 1 });
    Screen.up(60);

    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("is dropped by two buttons at once, when the main button is let go first", () => {
    const { onSpanChange, onSelect } = marking();

    Screen.move(60, { button: 2, buttons: 3 });
    // A browser tells of the main button in a move, and clicks; only the second button makes a release.
    Screen.move(60, { button: 0, buttons: 2 });
    fireEvent.click(Screen.plot(), { clientX: 60 });
    fireEvent.pointerUp(Screen.plot(), { ...mouse, button: 2, clientX: 60 });
    fireEvent.lostPointerCapture(Screen.plot(), mouse);

    expect(Screen.mark()).toBeNull();
    expect(onSpanChange).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
