import { dot, lineY, ruleY } from "@tanstack/charts";
import { mountCanvasChart, type CanvasChartHost } from "@tanstack/charts/canvas";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import type { SeriesPoint } from "../point-reduction.js";
import type { Span } from "../series-data.js";

export interface PlotLine {
  /** A CSS colour, custom properties included. */
  readonly paint: string;
  /** An SVG dash pattern; empty for a solid line. */
  readonly dash: string;
  /** In order of x. A null `y` breaks the line. */
  readonly points: readonly SeriesPoint[];
}

/** What a plot draws, whatever draws it. */
export interface PlotContent {
  readonly isTime: boolean;
  readonly x: Span;
  readonly y: Span;
  /** The lines of a plot this many pixels wide. */
  lines(width: number): readonly PlotLine[];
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
    // The engine watches class, style and data-theme; a product may switch its tokens with any attribute.
    this.observer = new MutationObserver(() => this.redrawSoon());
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
    if (this.frame !== undefined) cancelAnimationFrame(this.frame);
    this.clear();
  }

  private redrawSoon(): void {
    this.frame ??= requestAnimationFrame(() => {
      this.frame = undefined;
      this.chart?.update(this.options());
    });
  }

  private options() {
    return {
      definition: {
        chart: ({ width }: { width: number }) => this.spec(width),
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

  private spec(width: number) {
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
    const lines = content.lines(width).flatMap(({ paint, dash, points }, index) => {
      const drawn = points.map((point) => ({ x: x(point.x), y: point.y }));
      // A value with a gap on both sides has no segment: a dot keeps it in sight.
      const alone = drawn.filter(
        (point, at) => point.y !== null && (drawn[at - 1]?.y ?? null) === null && (drawn[at + 1]?.y ?? null) === null,
      );
      return [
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
    const axis = <Value>(format?: ((value: Value) => string) | undefined) => ({
      line: false,
      ticks: { size: 0, padding: fontSize / 2, ...(format && { format }) },
      tickLabels: { fontSize, opacity: 1 },
    });
    const number = (value: number) => content.formatNumber(value);
    const [from, to] = content.x;
    return {
      marks: [...lines, ruleY(content.rules, { stroke: text, strokeWidth: 1, strokeDasharray: "2 3" })],
      scales: {
        x: content.isTime
          ? { scale: scaleUtc().domain([new Date(from), new Date(to)]), axis: axis(content.formatTime) }
          : { scale: scaleLinear().domain([from, to]), axis: axis(number) },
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
}
