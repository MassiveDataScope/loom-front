import { ruleX, ruleY } from "@tanstack/charts";
import { mountCanvasChart, type CanvasChartHost } from "@tanstack/charts/canvas";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import type { Span } from "../series-data.js";
import { bandMarksOf, type PlotBand } from "./band-marks.js";
import { lineMarksOf, type PlotLine } from "./line-marks.js";
import { shapeMarksOf, type PlotShapes } from "./shape-painter.js";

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
  /** Values of y labelled with names down the side, the lowest on top, instead of numbered. */
  readonly rows?: { readonly places: readonly number[]; label(place: number): string };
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

/** What the theme and the person's settings say, as the host has them now. */
interface PlotStyle {
  readonly isForced: boolean;
  readonly lineWidth: number;
  readonly fontSize: number;
  /** The colour of the labels and of what parts named rows. */
  readonly text: string;
  readonly grid: string;
  /** The colour a series or a mark is drawn with: forced colours leave one tone. */
  paintOf(paint: string): string;
}

const FORCED_COLOURS = "(forced-colors: active)";
/** The engine redraws by itself when one of these changes in the host or an ancestor, and with forced colours. */
const WATCHED_BY_ENGINE: ReadonlySet<string | null> = new Set(["class", "style", "data-theme"]);
const FALLBACK_LINE_WIDTH = 2;
/** Of a rule's halo: the pixels of its line and those of ground on each side. */
const HALO_WIDTH = 4;
const FALLBACK_FONT_SIZE = 12;
/** Of the font size: how wide a character of a label is, on the generous side. */
const CHARACTER_WIDTH = 0.62;
/** Pixels a category label gets before some are left out. */
const CATEGORY_ROOM = 72;
/** Of the width, what the labels of categories down the side may take. */
const SIDE_SHARE = 0.4;
/** Of the font size, what a label takes of the height. */
const LINE_HEIGHT = 1.6;

/**
 * A plot drawn on canvas inside `host`, which it fills. It only draws: pointer, keyboard and every text for a person
 * are the chart's. It redraws when the host changes size and when the theme or a token changes.
 */
export class CanvasPlot {
  private chart: CanvasChartHost | undefined;
  private content: PlotContent | undefined;
  private frame: number | undefined;
  private readonly observer: MutationObserver;

  constructor(
    private readonly host: HTMLElement,
    private readonly label: string,
    private readonly onScales: (scales: PlotScales) => void,
  ) {
    // A product may switch its tokens with any attribute.
    this.observer = new MutationObserver((changes) => {
      if (!changes.some(({ attributeName }) => WATCHED_BY_ENGINE.has(attributeName))) this.redrawSoon();
    });
    for (let node = host.parentElement; node; node = node.parentElement) {
      this.observer.observe(node, { attributes: true });
    }
  }

  draw(content: PlotContent): void {
    this.content = content;
    if (this.chart) this.chart.update(this.options());
    else this.chart = mountCanvasChart(this.host, this.options());
  }

  /** Paints again now, with the theme and the pixel ratio there are. */
  redraw(): void {
    this.chart?.update(this.options());
  }

  clear(): void {
    this.content = undefined;
    this.chart?.destroy();
    this.chart = undefined;
  }

  destroy(): void {
    this.observer.disconnect();
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.clear();
  }

  private redrawSoon(): void {
    this.frame ??= requestAnimationFrame(() => {
      this.frame = undefined;
      this.redraw();
    });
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

  private spec(size: PlotSize) {
    const content = this.content!;
    const style = this.style();
    const { fontSize, text, grid } = style;
    const isHorizontal = content.isHorizontal === true;
    return {
      marks: this.marks(size, style),
      scales: isHorizontal
        ? { x: this.valueScale(style), y: this.sideScale(size.width, size.height, fontSize) }
        : {
            x: this.acrossScale(size.width, fontSize),
            y: content.rows ? this.rowScale(size, fontSize) : this.valueScale(style),
          },
      theme: { foreground: text, muted: text, grid },
    };
  }

  private style(): PlotStyle {
    const style = getComputedStyle(this.host);
    // Forced colours leave one tone: the patterns then tell the series apart.
    const isForced = window.matchMedia?.(FORCED_COLOURS).matches === true;
    const paintOf = (paint: string) => (isForced ? "CanvasText" : paint);
    return {
      isForced,
      lineWidth: Number.parseFloat(style.strokeWidth) || FALLBACK_LINE_WIDTH,
      fontSize: Number.parseFloat(style.fontSize) || FALLBACK_FONT_SIZE,
      text: paintOf("var(--nt-color-text-muted)"),
      grid: isForced ? "GrayText" : "var(--nt-chart-grid-color)",
      paintOf,
    };
  }

  /** From the bottom of the drawing up: bands, lines, shapes and the rules. */
  private marks({ width, height }: PlotSize, style: PlotStyle) {
    const { isForced, lineWidth, paintOf } = style;
    const content = this.content!;
    const isHorizontal = content.isHorizontal === true;
    const x = (value: number): number | Date => (content.isTime ? new Date(value) : value);
    const look = { isForced, lineWidth, x, isHorizontal };
    const painted = (paint: string) => ({ ...look, paint: paintOf(paint) });
    const lines = content.lines(width).flatMap((line, index) => lineMarksOf(line, index, painted(line.paint)));
    const shapes = content.shapes?.({ width, height }) ?? [];
    const bands = (content.bands?.(width) ?? []).flatMap((band, index) =>
      bandMarksOf(band, index, painted(band.paint)),
    );
    return [
      ...bands,
      ...lines,
      ...shapes.map((shape, index) => shapeMarksOf(shape, index, painted(shape.paint))),
      ...this.ruleMarks(style),
    ];
  }

  /** With named rows the rules only part one row from the next; otherwise they are references, over a halo. */
  private ruleMarks({ isForced, text, paintOf }: PlotStyle) {
    const { rules, rows, isHorizontal } = this.content!;
    const across = (look: Parameters<typeof ruleY>[1]) => (isHorizontal ? ruleX(rules, look) : ruleY(rules, look));
    const dashed = { strokeWidth: 1, strokeDasharray: "2 3" };
    if (rows) return [across({ ...dashed, stroke: text })];
    // The engine would otherwise draw a rule at half strength.
    const halo = { stroke: isForced ? "Canvas" : "var(--nt-color-bg)", strokeWidth: HALO_WIDTH, strokeOpacity: 1 };
    return [across(halo), across({ ...dashed, stroke: paintOf("var(--nt-color-text)"), strokeOpacity: 1 })];
  }

  /** The scale of the values: down the side, or along the foot of a horizontal plot. */
  private valueScale({ fontSize, grid }: PlotStyle) {
    const content = this.content!;
    const number = (value: number) => content.formatNumber(value);
    return {
      scale: scaleLinear().domain(content.y),
      nice: true,
      // The engine would otherwise fade the token to a tenth.
      grid: { stroke: grid, strokeOpacity: 1 },
      axis: this.axis(fontSize, number),
    };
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

  /** The named rows down the side, leaving out names there is no height for. */
  private rowScale({ width, height }: PlotSize, fontSize: number) {
    const content = this.content!;
    const [from, to] = content.y;
    const { places, label } = content.rows!;
    const step = Math.ceil(places.length / Math.max(1, Math.floor(height / (fontSize * LINE_HEIGHT))));
    const characters = Math.max(3, Math.floor((width * SIDE_SHARE) / (fontSize * CHARACTER_WIDTH)));
    const shown = places.filter((_, index) => index % step === 0);
    const axis = this.axis(fontSize, (place: number) => this.cut(label(place), characters), shown);
    return { scale: scaleLinear().domain([to, from]), axis };
  }

  private cut(text: string, characters: number): string {
    return text.length > characters ? `${text.slice(0, characters - 1)}…` : text;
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
    const label = (place: number) => this.cut(categories.label(place), characters);
    return this.axis(fontSize, label, places);
  }
}
