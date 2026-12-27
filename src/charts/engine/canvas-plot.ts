import { areaY, createMark, dot, lineY, ruleY, type SceneNode } from "@tanstack/charts";
import { mountCanvasChart, type CanvasChartHost } from "@tanstack/charts/canvas";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { Hatch, Outline, type PointShape } from "../marks.js";
import type { SeriesPoint } from "../point-reduction.js";
import type { Span } from "../series-data.js";

export interface PlotLine {
  /** A CSS colour, custom properties included. */
  readonly paint: string;
  /** An SVG dash pattern; empty for a solid line. */
  readonly dash: string;
  /** In order of x. A null `y` breaks the line. */
  readonly points: readonly SeriesPoint[];
  /** Whether the ground between the line and zero is painted too. */
  readonly isFilled?: boolean;
}

/** Bars from zero, each over a span of x. */
export interface PlotBoxes {
  readonly paint: string;
  readonly hatch: number;
  readonly boxes: readonly { readonly x1: number; readonly x2: number; readonly y: number }[];
}

export interface PlotPoints {
  readonly paint: string;
  readonly shape: PointShape;
  readonly points: readonly { readonly x: number; readonly y: number }[];
}

export type PlotShapes = PlotBoxes | PlotPoints;

export interface PlotSize {
  readonly width: number;
  readonly height: number;
}

/** What a plot draws, whatever draws it. */
export interface PlotContent {
  readonly isTime: boolean;
  readonly x: Span;
  readonly y: Span;
  /** The lines of a plot this many pixels wide. */
  lines(width: number): readonly PlotLine[];
  /** The bars or points of a plot this large. */
  shapes?(size: PlotSize): readonly PlotShapes[];
  /** An x of named places, one unit apart from 0, labelled instead of numbered. */
  readonly categories?: { readonly count: number; label(place: number): string };
  /** Values of y drawn across the plot. */
  readonly rules: readonly number[];
  formatNumber(value: number): string;
  readonly formatTime?: ((value: Date) => string) | undefined;
}

/** Where values fall in the plot, in pixels from its top left corner. */
export interface PlotScales {
  x(value: number): number;
  y(value: number): number;
  xValueAt(pixel: number): number;
  readonly width: number;
}

const FORCED_COLOURS = "(forced-colors: active)";
const FALLBACK_LINE_WIDTH = 2;
const FALLBACK_FONT_SIZE = 12;
const AREA_OPACITY = 0.18;
/** Of the font size: how wide a character of a label is, on the generous side. */
const CHARACTER_WIDTH = 0.62;
/** Pixels a category label gets before some are left out. */
const CATEGORY_ROOM = 72;

/** How the shapes of one series are drawn. */
interface Look {
  readonly paint: string;
  readonly isForced: boolean;
  readonly lineWidth: number;
  x(value: number): number | Date;
}

/** Draws one series' bars or points as scene nodes. */
class ShapePainter {
  constructor(
    private readonly paint: string,
    private readonly isForced: boolean,
    private readonly lineWidth: number,
    private readonly toX: (value: number) => number,
    private readonly toY: (value: number) => number,
  ) {}

  /** One bar with its texture. Under forced colours only the plain one is filled; the others are outlined. */
  bar(key: string, { x1, x2, y }: PlotBoxes["boxes"][number], hatch: number): SceneNode[] {
    const [left, right, top, base] = [this.toX(x1), this.toX(x2), this.toY(y), this.toY(0)];
    // A pixel between neighbours, while bars are wide enough to spare it.
    const gap = right - left > 4 ? 1 : 0;
    const box = { x: left, y: Math.min(top, base), width: right - left - gap, height: Math.abs(base - top) };
    const isHollow = this.isForced && hatch > 0;
    const style = isHollow ? { fill: "none", stroke: this.paint, strokeWidth: 1 } : { fill: this.paint };
    const ink = { stroke: this.isForced ? this.paint : "var(--nt-color-bg)", strokeWidth: 1.5 };
    return [
      { kind: "rect", key, ...box, style },
      ...Hatch.linesIn(hatch, box).map(([[fromX, fromY], [endX, endY]], line): SceneNode => {
        return { kind: "rule", key: `${key}-${line}`, x1: fromX, y1: fromY, x2: endX, y2: endY, style: ink };
      }),
    ];
  }

  point(key: string, shape: PointShape, { x, y }: PlotPoints["points"][number]): SceneNode {
    const centre = [this.toX(x), this.toY(y)] as const;
    const radius = this.lineWidth * 2;
    const style = { fill: this.paint };
    return shape === "circle"
      ? { kind: "dot", key, x: centre[0], y: centre[1], radius, style }
      : { kind: "area", key, points: Outline.of(shape, centre, radius), style };
  }
}

/**
 * A plot drawn on canvas inside `host`, which it fills. It only draws: pointer, keyboard and every text for a person
 * are the chart's. It redraws when the host changes size and when the theme or a token changes.
 */
export class CanvasPlot {
  private chart: CanvasChartHost | undefined;
  private content: PlotContent | undefined;
  private frame: number | undefined;
  private readonly observer: MutationObserver;
  private readonly forcedColours = window.matchMedia?.(FORCED_COLOURS);
  private readonly redrawSoon = (): void => {
    this.frame ??= requestAnimationFrame(() => {
      this.frame = undefined;
      this.chart?.update(this.options());
    });
  };

  constructor(
    private readonly host: HTMLElement,
    private readonly label: string,
    private readonly onScales: (scales: PlotScales) => void,
  ) {
    // The engine watches class, style and data-theme; a product may switch its tokens with any attribute.
    this.observer = new MutationObserver(this.redrawSoon);
    this.forcedColours?.addEventListener?.("change", this.redrawSoon);
    for (let node = host.parentElement; node; node = node.parentElement) {
      this.observer.observe(node, { attributes: true });
    }
  }

  draw(content: PlotContent): void {
    this.content = content;
    if (this.chart) this.chart.update(this.options());
    else this.chart = mountCanvasChart(this.host, this.options());
  }

  clear(): void {
    this.content = undefined;
    this.chart?.destroy();
    this.chart = undefined;
  }

  destroy(): void {
    this.observer.disconnect();
    this.forcedColours?.removeEventListener?.("change", this.redrawSoon);
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.clear();
  }

  private options() {
    return {
      definition: {
        chart: (size: PlotSize) => this.spec(size),
        keyboard: false,
        pointer: false,
        focus: false as const,
      },
      ariaLabel: this.label,
      onRender: ({ scene }: { readonly scene: ReturnType<CanvasChartHost["getScene"]> }) => {
        const { x, y } = scene.scales;
        this.onScales({
          x: (value) => x!.map(this.content?.isTime ? new Date(value) : value),
          y: (value) => y!.map(value),
          xValueAt: (pixel) => Number(x!.invert?.(pixel)),
          width: scene.width,
        });
      },
    };
  }

  private spec({ width, height }: PlotSize) {
    const content = this.content!;
    const style = getComputedStyle(this.host);
    const lineWidth = parseFloat(style.strokeWidth) || FALLBACK_LINE_WIDTH;
    const fontSize = parseFloat(style.fontSize) || FALLBACK_FONT_SIZE;
    // Forced colours leave one tone: the patterns then tell the series apart.
    const isForced = window.matchMedia?.(FORCED_COLOURS).matches === true;
    const paintOf = (paint: string) => (isForced ? "CanvasText" : paint);
    const text = paintOf("var(--nt-color-text-muted)");
    const grid = isForced ? "GrayText" : "var(--nt-chart-grid-color)";
    const x = (value: number): number | Date => (content.isTime ? new Date(value) : value);
    const lines = content.lines(width).flatMap(({ paint, dash, points, isFilled }, index) => {
      const drawn = points.map((point) => ({ x: x(point.x), y: point.y }));
      // A value with a gap on both sides has no segment: a dot keeps it in sight.
      const alone = drawn.filter(
        (point, at) => point.y !== null && (drawn[at - 1]?.y ?? null) === null && (drawn[at + 1]?.y ?? null) === null,
      );
      // Forced colours have one tone: areas would hide each other.
      const area =
        isFilled && !isForced
          ? [areaY(drawn, { id: `area-${index}`, x: "x", y: "y", fill: paint, fillOpacity: AREA_OPACITY })]
          : [];
      return [
        ...area,
        lineY(drawn, {
          id: `line-${index}`,
          x: "x",
          y: "y",
          stroke: paintOf(paint),
          strokeWidth: lineWidth,
          ...(dash && { strokeDasharray: dash }),
          lineCap: "butt",
        }),
        dot(alone, { id: `alone-${index}`, x: "x", y: "y", r: lineWidth * 1.5, fill: paintOf(paint) }),
      ];
    });
    const axis = <Value>(format?: ((value: Value) => string) | undefined, values?: readonly Value[]) => ({
      line: false,
      ticks: { size: 0, padding: fontSize / 2, ...(format && { format }), ...(values && { values }) },
      tickLabels: { fontSize, opacity: 1, thin: true },
    });
    const number = (value: number) => content.formatNumber(value);
    const [from, to] = content.x;
    const xAxis = () => {
      const { categories } = content;
      if (categories) {
        const step = Math.ceil(categories.count / Math.max(1, Math.floor(width / CATEGORY_ROOM)));
        const places = Array.from({ length: Math.ceil(categories.count / step) }, (_, index) => index * step);
        const room = Math.max(3, Math.floor((width * step) / categories.count / (fontSize * CHARACTER_WIDTH)));
        const label = (place: number) => {
          const text = categories.label(place);
          return text.length > room ? `${text.slice(0, room - 1)}…` : text;
        };
        return { scale: scaleLinear().domain([from, to]), axis: axis(label, places) };
      }
      return content.isTime
        ? { scale: scaleUtc().domain([new Date(from), new Date(to)]), axis: axis(content.formatTime) }
        : { scale: scaleLinear().domain([from, to]), axis: axis(number) };
    };
    const shapes = content.shapes?.({ width, height }) ?? [];
    const look = { isForced, lineWidth, x };
    return {
      marks: [
        ...lines,
        ...shapes.map((shape, index) => this.shapeMark(shape, index, { ...look, paint: paintOf(shape.paint) })),
        ruleY(content.rules, { stroke: text, strokeWidth: 1, strokeDasharray: "2 3" }),
      ],
      scales: {
        x: xAxis(),
        y: {
          scale: scaleLinear().domain(content.y),
          nice: true,
          grid: { stroke: grid },
          axis: axis(number),
        },
      },
      theme: { foreground: text, muted: text, grid },
    };
  }

  /** Bars or points as a mark of their own: the engine has no textures and draws every point round. */
  private shapeMark(shape: PlotShapes, index: number, look: Look) {
    const id = `shapes-${index}`;
    return createMark(() => ({
      id,
      channels: {},
      render: ({ scales }) => {
        const painter = new ShapePainter(
          look.paint,
          look.isForced,
          look.lineWidth,
          (value) => scales.x!.map(look.x(value)),
          (value) => scales.y!.map(value),
        );
        const nodes =
          "boxes" in shape
            ? shape.boxes.flatMap((box, at) => painter.bar(`${id}-${at}`, box, shape.hatch))
            : shape.points.map((point, at) => painter.point(`${id}-${at}`, shape.shape, point));
        return { nodes };
      },
    }));
  }
}
