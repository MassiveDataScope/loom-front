import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef, type ComponentType, type Ref } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AreaChart,
  BarChart,
  Heatmap,
  Histogram,
  LineChart,
  RangeChart,
  ScatterChart,
  StateTimeline,
  type ChartHandle,
} from "../../../src/charts";
import type { PlotScales } from "../../../src/charts/engine/canvas-plot";
import { JsonTable } from "../../../src/data";
import { stubJsdomLayout } from "../../support/jsdom-layout";
import { RecordingCanvas } from "../../support/recording-canvas";

const redraws = vi.hoisted(() => ({ count: 0 }));

/** The engine as far as the picture sees it: a canvas in the host while there is a drawing. */
vi.mock("../../../src/charts/engine/canvas-plot", () => ({
  CanvasPlot: class {
    constructor(
      private readonly host: HTMLElement,
      _label: string,
      private readonly onScales: (scales: PlotScales) => void,
    ) {}
    draw() {
      this.host.replaceChildren(Object.assign(document.createElement("canvas"), { width: 800, height: 400 }));
      this.onScales({ x: (value) => value, y: (value) => value, xValueAt: (pixel) => pixel, width: 400 });
    }
    redraw() {
      redraws.count += 1;
    }
    clear() {
      this.host.replaceChildren();
    }
    destroy() {}
  },
}));

let canvas: RecordingCanvas;

beforeAll(stubJsdomLayout);
beforeEach(() => {
  vi.stubGlobal("devicePixelRatio", 2);
  redraws.count = 0;
  canvas = RecordingCanvas.install();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const table = new JsonTable({
  columns: [
    { name: "at", type: "float64" },
    { name: "a", type: "float64" },
    { name: "b", type: "float64" },
    { name: "kind", type: "utf8" },
    { name: "began", type: "timestamp" },
    { name: "ended", type: "timestamp" },
  ],
});
table.open();
table.append([
  { at: 1, a: 2, b: 5, kind: "up", began: "2026-01-01T00:00:00Z", ended: "2026-01-01T01:00:00Z" },
  { at: 2, a: 4, b: null, kind: "down", began: "2026-01-01T01:00:00Z", ended: "2026-01-01T02:00:00Z" },
]);
table.close("complete");

/** A source that stays open, with a row of its own unless asked for none. */
class LiveSource {
  static of(rows: number): JsonTable {
    const live = new JsonTable({
      columns: [
        { name: "at", type: "float64" },
        { name: "a", type: "float64" },
        { name: "b", type: "float64" },
      ],
    });
    live.open();
    live.append(Array.from({ length: rows }, (_, at) => ({ at, a: at + 1, b: at + 2 })));
    return live;
  }
}

const series = [
  { column: "a", label: "Alpha" },
  { column: "b", label: "Beta" },
];
const common = { source: table, label: "Readings" };

type WithRef = { readonly ref: Ref<ChartHandle> };
const goal = [{ label: "Goal", value: 3 }];
const states = [
  { value: "up", label: "Running well", tone: "success", texture: "solid" },
  { value: "off", label: "Switched off", tone: "neutral", texture: "dots" },
] as const;

function Line({ ref }: WithRef) {
  return <LineChart {...common} ref={ref} x="at" series={series} references={goal} />;
}
function Area({ ref }: WithRef) {
  return <AreaChart {...common} ref={ref} x="at" series={series} />;
}
function Bar({ ref }: WithRef) {
  return <BarChart {...common} ref={ref} category="kind" series={series} />;
}
function Counts({ ref }: WithRef) {
  return <Histogram {...common} ref={ref} value="b" />;
}
function Scatter({ ref }: WithRef) {
  return <ScatterChart {...common} ref={ref} x="at" y="a" />;
}
function Range({ ref }: WithRef) {
  return <RangeChart {...common} ref={ref} x="at" typical="a" min="at" max="b" />;
}
function Heat({ ref }: WithRef) {
  return <Heatmap {...common} ref={ref} x="kind" y="at" value="a" />;
}
function Timeline({ ref }: WithRef) {
  return <StateTimeline {...common} ref={ref} lane="kind" start="began" end="ended" state="kind" states={states} />;
}

const CHARTS: Record<string, ComponentType<WithRef>> = {
  line: Line,
  area: Area,
  bar: Bar,
  histogram: Counts,
  scatter: Scatter,
  range: Range,
  heatmap: Heat,
  timeline: Timeline,
};

/** A chart on screen, asked for its picture. */
class Shown {
  static picture(kind: string): Promise<Blob | null> {
    const ref = createRef<ChartHandle>();
    const Chart = CHARTS[kind]!;
    render(<Chart ref={ref} />);
    return act(() => ref.current!.toImage());
  }
}

describe("a chart as a picture", () => {
  it.each(Object.keys(CHARTS))("gives a PNG of the %s chart under its title", async (kind) => {
    const picture = await Shown.picture(kind);

    expect(picture?.type).toBe("image/png");
    expect(canvas.texts[0]).toBe("Readings");
    expect(canvas.of("drawImage")).toHaveLength(1);
  });

  it("names the series and the references as the legend does", async () => {
    await Shown.picture("line");

    expect(canvas.texts).toEqual(["Readings", "Alpha", "Beta", "Goal: 3"]);
  });

  it("carries the scale of a heatmap and the states of a timeline", async () => {
    await Shown.picture("heatmap");
    expect(canvas.texts).toContain("No data");
    cleanup();
    await Shown.picture("timeline");

    expect(canvas.texts).toEqual(expect.arrayContaining(["Running well", "Switched off", "down"]));
  });
});

describe("the picture of a chart", () => {
  it("copies the drawing at its own pixels, on a ground, after drawing it again", async () => {
    await Shown.picture("line");

    const [surface, x, y, width, height] = canvas.of("drawImage")[0]!.args as [HTMLCanvasElement, ...number[]];
    expect([surface.width, width, height]).toEqual([800, 400, 200]);
    expect([x! * 2, y! * 2].every(Number.isInteger)).toBe(true);
    expect(canvas.picture!.width).toBe((400 + 2 * x!) * 2);
    expect(canvas.of("fillRect")[0]!.args.slice(0, 2)).toEqual([0, 0]);
    expect(redraws.count).toBe(1);
  });

  it("says what was left out and that the data is partial, as the screen does", async () => {
    const ref = createRef<ChartHandle>();
    const status = { kind: "truncated" as const, message: "first 2 rows" };
    render(<Histogram {...common} ref={ref} value="b" status={status} />);
    await act(() => ref.current!.toImage());

    expect(canvas.texts.join(" ")).toContain(screen.getByRole("status").textContent);
    expect(canvas.texts).toContain("Rows left out, with no number to count: 1");
  });

  it("says that a live source is still loading", async () => {
    const ref = createRef<ChartHandle>();
    render(<LineChart source={LiveSource.of(2)} ref={ref} label="Live" x="at" series={series} />);
    await act(() => ref.current!.toImage());

    expect(canvas.texts).toContain("Loading data");
  });

  it("leaves out the focus, its detail, the selection and the table", async () => {
    const ref = createRef<ChartHandle>();
    render(<LineChart {...common} ref={ref} x="at" series={series} />);
    for (const key of ["ArrowRight", "Enter"]) fireEvent.keyDown(screen.getByRole("application"), { key });
    await act(() => ref.current!.toImage());

    expect(canvas.texts).toEqual(["Readings", "Alpha", "Beta"]);
  });

  it("breaks a long label into lines that fit the picture, whole words or not", async () => {
    const ref = createRef<ChartHandle>();
    const label = `${"response time ".repeat(8)}${"x".repeat(90)}`;
    render(<LineChart {...common} ref={ref} label={label} x="at" series={[series[0]!]} />);
    await act(() => ref.current!.toImage());

    expect(canvas.texts.length).toBeGreaterThan(2);
    expect(Math.max(...canvas.texts.map((text) => text.length * 8))).toBeLessThanOrEqual(400);
    expect(canvas.texts.join("").replaceAll(" ", "")).toBe(label.replaceAll(" ", ""));
  });
});

describe("a chart with no picture to give", () => {
  it("is null while nothing is drawn", async () => {
    const empty = new JsonTable({ columns: [{ name: "a", type: "float64" }] });
    const ref = createRef<ChartHandle>();
    render(<Histogram source={empty} ref={ref} label="Nothing" value="a" />);

    expect(await act(() => ref.current!.toImage())).toBeNull();
    expect(canvas.drawn).toEqual([]);
  });

  it("is null once the chart is gone", async () => {
    const ref = createRef<ChartHandle>();
    const { unmount } = render(<LineChart {...common} ref={ref} x="at" series={series} />);
    const handle = ref.current!;
    unmount();

    expect(await handle.toImage()).toBeNull();
  });
});

describe("what is on screen when the picture is taken", () => {
  it("is null while the drawing is of rows that have left", async () => {
    const ref = createRef<ChartHandle>();
    const { rerender } = render(<LineChart {...common} ref={ref} x="at" series={series} />);
    rerender(<LineChart source={LiveSource.of(0)} label="Readings" ref={ref} x="at" series={[series[1]!]} />);

    expect(screen.getByRole("application").dataset.stale).toBe("true");
    expect(await act(() => ref.current!.toImage())).toBeNull();
    expect(canvas.drawn).toEqual([]);
  });

  it("is named as the chart is once the compositor has arrived", async () => {
    const ref = createRef<ChartHandle>();
    const { rerender } = render(<LineChart {...common} ref={ref} x="at" series={series} />);
    const asked = ref.current!.toImage();
    rerender(<LineChart {...common} label="Renamed" ref={ref} x="at" series={series} />);
    await act(() => asked);

    expect(canvas.texts[0]).toBe("Renamed");
  });

  it.each(["clientWidth", "clientHeight"])("is null when the plot has no %s", async (side) => {
    const ref = createRef<ChartHandle>();
    render(<LineChart {...common} ref={ref} x="at" series={series} />);
    Object.defineProperty(screen.getByRole("application"), side, { value: 0 });

    expect(await act(() => ref.current!.toImage())).toBeNull();
  });

  it("is null when the chart is not visible", async () => {
    const ref = createRef<ChartHandle>();
    render(<LineChart {...common} ref={ref} x="at" series={series} />);
    screen.getByRole("application").style.visibility = "hidden";

    expect(await act(() => ref.current!.toImage())).toBeNull();
  });

  it("fails, rather than giving nothing, when the canvas cannot be encoded", async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementation((done) => done(null));
    const ref = createRef<ChartHandle>();
    render(<LineChart {...common} ref={ref} x="at" series={series} />);

    await expect(act(() => ref.current!.toImage())).rejects.toThrow("could not be encoded");
  });
});

describe("the picture of a chart with a span", () => {
  it("says that the span holds no point, and not the way out of it", async () => {
    const ref = createRef<ChartHandle>();
    const span = { from: 1.2, to: 1.8 };
    render(<LineChart {...common} ref={ref} x="at" series={series} span={span} onSpanChange={() => undefined} />);

    await act(() => ref.current!.toImage());

    expect(canvas.texts).toContain("No points in this span");
    expect(canvas.texts).not.toContain("Show all");
  });
});
