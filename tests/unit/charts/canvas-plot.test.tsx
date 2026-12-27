import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CanvasPlot, type PlotContent, type PlotScales } from "../../../src/charts/engine/canvas-plot";

/** jsdom draws nothing: the engine's canvas host is replaced, and what the plot hands it is read back. */
const engine = vi.hoisted(() => {
  interface Axis {
    format?: (value: unknown) => string;
    values?: number[];
  }
  interface Spec {
    marks: unknown[];
    scales: { x: { axis: { ticks: Axis } }; y: { axis: { ticks: Axis }; scale: { domain(): number[] } } };
    theme: { foreground: string; grid: string };
  }
  interface Scene {
    width: number;
    height?: number;
    scales: Record<"x" | "y", { map(value: unknown): number; invert(pixel: number): number }>;
  }
  interface Options {
    definition: { chart(size: { width: number; height?: number }): Spec };
    onRender(rendered: { scene: Scene }): void;
  }
  const host = { update: vi.fn<(options: Options) => void>(), destroy: vi.fn() };
  return { host, mount: vi.fn<(element: HTMLElement, options: Options) => typeof host>(() => host) };
});

vi.mock("@tanstack/charts/canvas", () => ({ mountCanvasChart: engine.mount }));
const widths: number[] = [];
const content = (extra: Partial<PlotContent> = {}): PlotContent => ({
  isTime: false,
  x: [0, 10],
  y: [0, 5],
  rules: [3],
  lines: (width) => {
    widths.push(width);
    return [
      {
        paint: "var(--nt-color-series-1)",
        dash: "6 4",
        points: [
          { row: 0, x: 0, y: 1 },
          { row: 1, x: 5, y: null },
          { row: 2, x: 10, y: 2 },
        ],
      },
    ];
  },
  formatNumber: (value) => `n${value}`,
  ...extra,
});

const frames: FrameRequestCallback[] = [];
const onScales = vi.fn<(scales: PlotScales) => void>();

function mounted(plotContent: PlotContent = content()) {
  const parent = document.body.appendChild(document.createElement("div"));
  const host = parent.appendChild(document.createElement("div"));
  const plot = new CanvasPlot(host, "Readings", onScales);
  plot.draw(plotContent);
  const options = engine.mount.mock.calls.at(-1)![1];
  return { parent, plot, options };
}

beforeEach(() => {
  widths.length = 0;
  frames.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("CanvasPlot", () => {
  it("mounts once and updates the same drawing", () => {
    const { plot } = mounted();

    plot.draw(content());

    expect(engine.mount).toHaveBeenCalledTimes(1);
    expect(engine.host.update).toHaveBeenCalledTimes(1);
  });

  it("asks for the lines of its width, and formats the axes with the given format", () => {
    const { options } = mounted();

    const spec = options.definition.chart({ width: 320 });

    expect(widths).toEqual([320]);
    // One line, its lone values and the reference rules.
    expect(spec.marks).toHaveLength(3);
    expect(spec.scales.y.axis.ticks.format?.(2)).toBe("n2");
    expect(spec.scales.x.axis.ticks.format?.(7)).toBe("n7");
    expect(spec.theme.foreground).toBe("var(--nt-color-text-muted)");
  });

  it("leaves a time axis to the engine unless a format is given", () => {
    const plain = mounted(content({ isTime: true })).options.definition.chart({ width: 100 });
    const formatted = mounted(content({ isTime: true, formatTime: () => "noon" })).options.definition.chart({
      width: 100,
    });

    expect(plain.scales.x.axis.ticks.format).toBeUndefined();
    expect(formatted.scales.x.axis.ticks.format?.(new Date(0))).toBe("noon");
  });

  it("draws with the system's colours under forced colours", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));

    const spec = mounted().options.definition.chart({ width: 100 });

    expect(spec.theme).toMatchObject({ foreground: "CanvasText", grid: "GrayText" });
  });

  it.each([false, true])("tells where values fall once drawn, on a time axis: %s", (isTime) => {
    const { options } = mounted(content({ isTime }));
    const x = { map: vi.fn(() => 40), invert: () => 7 };
    const y = { map: () => 12, invert: () => 0 };

    options.onRender({ scene: { width: 300, scales: { x, y } } });
    const scales = onScales.mock.calls[0]![0];

    expect([scales.x(1000), scales.y(2), scales.xValueAt(40), scales.width]).toEqual([40, 12, 7, 300]);
    expect(x.map).toHaveBeenCalledWith(isTime ? new Date(1000) : 1000);
  });

  it("puts the values across and the categories down, first on top, when horizontal", () => {
    const categories = { count: 2, label: (place: number) => `c${place}` };
    const { options } = mounted(content({ isHorizontal: true, categories, x: [-0.5, 1.5], y: [0, 5] }));

    const spec = options.definition.chart({ width: 400 });
    const x = { map: (value: number) => value * 10, invert: (pixel: number) => pixel / 10 };
    const y = { map: (value: number) => value * 100, invert: (pixel: number) => pixel / 100 };
    options.onRender({ scene: { width: 400, height: 250, scales: { x, y } } });
    const scales = onScales.mock.calls[0]![0];

    expect(spec.scales.x.axis.ticks.format?.(2)).toBe("n2");
    expect(spec.scales.y.axis.ticks.format?.(1)).toBe("c1");
    expect(spec.scales.y.scale.domain()).toEqual([1.5, -0.5]);
    expect([scales.x(1), scales.y(2), scales.xValueAt(100), scales.horizontal]).toEqual([100, 20, 1, { height: 250 }]);
  });

  it.each([
    ["a fill, its two edges and the whisker of a lone point", false, 4],
    ["only the edges and the whisker under forced colours", true, 3],
  ])("draws a band as %s", (_case, matches, marks) => {
    vi.stubGlobal("matchMedia", () => ({ matches }));
    const points = [
      { x: 0, low: 1, high: 2 },
      { x: 1, low: 1, high: 3 },
      { x: 2, low: null, high: null },
      { x: 3, low: 2, high: 4 },
    ];
    const { options } = mounted(
      content({ lines: () => [], rules: [], bands: () => [{ paint: "var(--nt-color-text)", points }] }),
    );

    // The rules are a mark of their own even when there are none.
    expect(options.definition.chart({ width: 100 }).marks).toHaveLength(marks + 1);
  });

  it("labels rows down the side, the first on top, at the places it is given", () => {
    const rows = { places: [0.5, 2], label: (place: number) => `r${place}` };

    const spec = mounted(content({ rows, y: [-0.5, 2.5] })).options.definition.chart({ width: 400, height: 200 });

    expect(spec.scales.y.scale.domain()).toEqual([2.5, -0.5]);
    expect(spec.scales.y.axis.ticks.values).toEqual([0.5, 2]);
    expect(spec.scales.y.axis.ticks.format?.(2)).toBe("r2");
  });

  it("redraws once in the next frame when ancestors change, such as for a new theme", async () => {
    const { parent } = mounted();

    parent.setAttribute("data-theme", "dark");
    await Promise.resolve();
    parent.setAttribute("data-brand", "other");
    await Promise.resolve();

    expect(frames).toHaveLength(1);
    frames[0]!(0);
    expect(engine.host.update).toHaveBeenCalledTimes(1);
  });

  it("removes the drawing when cleared, and stops watching when destroyed", async () => {
    const { parent, plot } = mounted();

    plot.clear();
    expect(engine.host.destroy).toHaveBeenCalledTimes(1);

    parent.setAttribute("data-theme", "dark");
    await Promise.resolve();
    plot.destroy();
    parent.setAttribute("data-theme", "light");
    await Promise.resolve();

    expect(cancelAnimationFrame).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(1);
  });
});
