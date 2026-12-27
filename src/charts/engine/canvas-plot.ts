import { areaY, createMark, dot, lineY, ruleX, ruleY, type SceneNode } from "@tanstack/charts";
import { mountCanvasChart, type CanvasChartHost } from "@tanstack/charts/canvas";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { Hatch, Outline, type Box, type PointShape } from "../marks.js";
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

/** Bars, each over a span of x, from zero or from where it says. */
export interface PlotBoxes {
  readonly paint: string;
  readonly hatch: number;
  readonly boxes: readonly { readonly x1: number; readonly x2: number; readonly from?: number; readonly y: number }[];
}

/** The ground between a minimum and a maximum, with its two edges. */
export interface PlotBand {
  readonly paint: string;
  /** In order of x. A null break the band. */
  readonly points: readonly { readonly x: number; readonly low: number | null; readonly high: number | null }[];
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
  /** Whether x runs down the side, its lowest on top, and y across. For categories with bars. */
  readonly isHorizontal?: boolean;
  readonly x: Span;
  readonly y: Span;
  /** The lines of a plot this many pixels wide. */
  lines(width: number): readonly PlotLine[];
  /** The bands of a plot this many pixels wide, drawn under its lines. */
  bands?(width: number): readonly PlotBand[];
  /** The bars or points of a plot this large. */
  shapes?(size: PlotSize): readonly PlotShapes[];
  /** An x of named places, one unit apart from 0, labelled instead of numbered. */
  readonly categories?: { readonly count: number; label(place: number): string };
  /** Values of y drawn across the plot. */
  readonly rules: readonly number[];
  formatNumber(value: number): string;
  readonly formatTime?: (value: Date) => string;
}

/**
 * Where values fall in the plot, in pixels from its top left corner. `x` and `y` are the axes of the data: in a
 * horizontal plot `x` answers a height and `y` a distance from the left.
 */
export interface PlotScales {
  x(value: number): number;
  y(value: number): number;
  xValueAt(pixel: number): number;
  readonly width: number;
  /** Present in a horizontal plot, with its height in pixels. */
  readonly horizontal?: { readonly height: number };
}

const FORCED_COLOURS = "(forced-colors: active)";
const FALLBACK_LINE_WIDTH = 2;
const FALLBACK_FONT_SIZE = 12;
const AREA_OPACITY = 0.18;
/** Of the font size: how wide a character of a label is, on the generous side. */
const CHARACTER_WIDTH = 0.62;
/** Pixels a category label gets before some are left out. */
const CATEGORY_ROOM = 72;
/** Of the width, what the labels of categories down the side may take. */
const SIDE_SHARE = 0.4;
/** Of the font size, what a label takes of the height. */
const LINE_HEIGHT = 1.6;

/** How the shapes of one series are drawn. */
interface Look {
  readonly paint: string;
  readonly isForced: boolean;
  readonly lineWidth: number;
  x(value: number): number | Date;
  /** Whether x runs down the side. */
  readonly isHorizontal: boolean;
}

/** Draws one series' bars or points as scene nodes. */
class ShapePainter {
  constructor(
    private readonly paint: string,
    private readonly isForced: boolean,
    private readonly lineWidth: number,
    private readonly isHorizontal: boolean,
    /** Where a value of each axis falls, in pixels from the left and from the top. */
    private readonly at: (x: number, y: number) => readonly [number, number],
  ) {}

  /** One bar with its texture. Under forced colours only the plain one is filled; the others are outlined. */
  bar(key: string, shape: PlotBoxes["boxes"][number], hatch: number): SceneNode[] {
    const box = this.boxOf(shape);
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

  /** A pixel short of its neighbours, beside it and under it, while it is large enough to spare it. */
  private boxOf({ x1, x2, from = 0, y }: PlotBoxes["boxes"][number]): Box {
    const [one, other] = [this.at(x1, from), this.at(x2, y)];
    const box = {
      x: Math.min(one[0], other[0]),
      y: Math.min(one[1], other[1]),
      width: Math.abs(other[0] - one[0]),
      height: Math.abs(other[1] - one[1]),
    };
    const [along, up] = this.isHorizontal ? (["height", "width"] as const) : (["width", "height"] as const);
    if (box[along] > 4) box[along] -= 1;
    if (from !== 0 && box[up] > 2) {
      box[up] -= 1;
      if (this.isHorizontal) box.x += 1;
    }
    return box;
  }

  point(key: string, shape: PointShape, { x, y }: PlotPoints["points"][number]): SceneNode {
    const centre = this.at(x, y);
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
        this.onScales(this.scalesOf(scene));
      },
    };
  }

  private scalesOf({ scales, width, height }: ReturnType<CanvasChartHost["getScene"]>): PlotScales {
    const { x, y } = scales;
    // Horizontal, the engine's x holds our values and its y our categories.
    const isHorizontal = this.content?.isHorizontal === true;
    const [along, value] = isHorizontal ? [y!, x!] : [x!, y!];
    return {
      x: (at) => along.map(this.content?.isTime ? new Date(at) : at),
      y: (at) => value.map(at),
      xValueAt: (pixel) => Number(along.invert?.(pixel)),
      width,
      ...(isHorizontal && { horizontal: { height } }),
    };
  }

  private spec({ width, height }: PlotSize) {
    const content = this.content!;
    const style = getComputedStyle(this.host);
    const lineWidth = Number.parseFloat(style.strokeWidth) || FALLBACK_LINE_WIDTH;
    const fontSize = Number.parseFloat(style.fontSize) || FALLBACK_FONT_SIZE;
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
    const number = (value: number) => content.formatNumber(value);
    const shapes = content.shapes?.({ width, height }) ?? [];
    const look = { isForced, lineWidth, x, isHorizontal: content.isHorizontal === true };
    const valueScale = () => ({
      scale: scaleLinear().domain(content.y),
      nice: true,
      grid: { stroke: grid },
      axis: this.axis(fontSize, number),
    });
    const rule = { stroke: text, strokeWidth: 1, strokeDasharray: "2 3" };
    const bands = (content.bands?.(width) ?? []).flatMap((band, index) =>
      this.bandMarks(band, index, { ...look, paint: paintOf(band.paint) }),
    );
    return {
      marks: [
        ...bands,
        ...lines,
        ...shapes.map((shape, index) => this.shapeMark(shape, index, { ...look, paint: paintOf(shape.paint) })),
        look.isHorizontal ? ruleX(content.rules, rule) : ruleY(content.rules, rule),
      ],
      scales: look.isHorizontal
        ? { x: valueScale(), y: this.sideScale(width, height, fontSize) }
        : { x: this.acrossScale(width, fontSize), y: valueScale() },
      theme: { foreground: text, muted: text, grid },
    };
  }

  /**
   * A band as its fill, its two edges, dashed so that they are not taken for series, and a stroke from minimum to
   * maximum where a position has no neighbour to make a band with. Forced colours have one tone: no fill then.
   */
  private bandMarks({ points }: PlotBand, index: number, look: Look) {
    const drawn = points.map((point) => ({ x: look.x(point.x), low: point.low, high: point.high }));
    const alone = points.filter(
      (point, at) =>
        point.low !== null && (points[at - 1]?.low ?? null) === null && (points[at + 1]?.low ?? null) === null,
    );
    const edge = (end: "low" | "high") =>
      lineY(drawn, {
        id: `band-${end}-${index}`,
        x: "x",
        y: end,
        stroke: look.paint,
        strokeWidth: 1,
        strokeDasharray: "6 3",
      });
    const fill = look.isForced
      ? []
      : [
          areaY(drawn, {
            id: `band-${index}`,
            x: "x",
            y1: "low",
            y2: "high",
            fill: look.paint,
            fillOpacity: AREA_OPACITY,
          }),
        ];
    const whiskers = createMark(() => ({
      id: `band-alone-${index}`,
      channels: {},
      render: ({ scales }) => ({
        nodes: alone.map((point, at): SceneNode => {
          const x = scales.x!.map(look.x(point.x));
          const [y1, y2] = [scales.y!.map(point.low), scales.y!.map(point.high)];
          const style = { stroke: look.paint, strokeWidth: look.lineWidth };
          return { kind: "rule", key: `band-alone-${index}-${at}`, x1: x, y1, x2: x, y2, style };
        }),
      }),
    }));
    return [...fill, edge("low"), edge("high"), whiskers];
  }

  private axis<Value>(fontSize: number, format?: (value: Value) => string, values?: readonly Value[]) {
    return {
      line: false,
      ticks: { size: 0, padding: fontSize / 2, ...(format && { format }), ...(values && { values }) },
      tickLabels: { fontSize, opacity: 1, thin: true },
    };
  }

  /** The scale of x along the foot of the plot. */
  private acrossScale(width: number, fontSize: number) {
    const content = this.content!;
    const [from, to] = content.x;
    const { categories } = content;
    if (categories) {
      const step = Math.ceil(categories.count / Math.max(1, Math.floor(width / CATEGORY_ROOM)));
      const room = Math.floor((width * step) / categories.count / (fontSize * CHARACTER_WIDTH));
      const labels = this.categoryAxis(categories, step, room, fontSize);
      return { scale: scaleLinear().domain([from, to]), axis: labels };
    }
    if (content.isTime) {
      return {
        scale: scaleUtc().domain([new Date(from), new Date(to)]),
        axis: this.axis(fontSize, content.formatTime),
      };
    }
    const number = (value: number) => content.formatNumber(value);
    return { scale: scaleLinear().domain([from, to]), axis: this.axis(fontSize, number) };
  }

  /** The categories of x down the side, the first on top. */
  private sideScale(width: number, height: number, fontSize: number) {
    const content = this.content!;
    const [from, to] = content.x;
    const categories = content.categories!;
    const lines = Math.max(1, Math.floor(height / (fontSize * LINE_HEIGHT)));
    const room = Math.floor((width * SIDE_SHARE) / (fontSize * CHARACTER_WIDTH));
    const labels = this.categoryAxis(categories, Math.ceil(categories.count / lines), room, fontSize);
    return { scale: scaleLinear().domain([to, from]), axis: labels };
  }

  /** One label every `step` categories, cut to the characters there is room for. */
  private categoryAxis(
    categories: NonNullable<PlotContent["categories"]>,
    step: number,
    room: number,
    fontSize: number,
  ) {
    const places = Array.from({ length: Math.ceil(categories.count / step) }, (_, index) => index * step);
    const characters = Math.max(3, room);
    const label = (place: number) => {
      const text = categories.label(place);
      return text.length > characters ? `${text.slice(0, characters - 1)}…` : text;
    };
    return this.axis(fontSize, label, places);
  }

  /** Bars or points as a mark of their own: the engine has no textures and draws every point round. */
  private shapeMark(shape: PlotShapes, index: number, look: Look) {
    const id = `shapes-${index}`;
    return createMark(() => ({
      id,
      channels: {},
      render: ({ scales }) => {
        const at = (x: number, y: number): readonly [number, number] => {
          const along = look.x(x);
          return look.isHorizontal
            ? [scales.x!.map(y), scales.y!.map(along)]
            : [scales.x!.map(along), scales.y!.map(y)];
        };
        const painter = new ShapePainter(look.paint, look.isForced, look.lineWidth, look.isHorizontal, at);
        const nodes =
          "boxes" in shape
            ? shape.boxes.flatMap((box, at) => painter.bar(`${id}-${at}`, box, shape.hatch))
            : shape.points.map((point, at) => painter.point(`${id}-${at}`, shape.shape, point));
        return { nodes };
      },
    }));
  }
}
