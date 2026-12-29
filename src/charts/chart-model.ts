import type { MouseEvent } from "react";
import type { ChartPlace } from "./chart-keys.js";
import type { PlotScales } from "./engine/canvas-plot.js";
import type { ChartSelection } from "./series.js";
import type { SeriesStyle } from "./series-palette.js";

export interface ChartPointer {
  /** In pixels from the plot's top left corner. */
  readonly x: number;
  readonly y: number;
  /** Which pointer it is; absent for a click. */
  readonly id?: number | undefined;
  /** The buttons held, as a pointer event tells them: 1 is the main one alone. */
  readonly buttons?: number;
}

/** Where on the plot a pointer event happened. */
export class PlotPointer {
  static of(event: MouseEvent<HTMLElement> & { readonly pointerId?: number }): ChartPointer {
    const box = event.currentTarget.getBoundingClientRect();
    const at = { x: event.clientX - box.left, y: event.clientY - box.top };
    return { ...at, id: event.pointerId, buttons: event.buttons };
  }
}

/** Where an element is, in the values of the two axes. A null `y` has nowhere to be marked. */
export interface ChartSpot {
  readonly x: number;
  readonly y: number | null;
  /** How far the element reaches to each side of `x`, for one that has a width, such as a bar. */
  readonly halfWidth?: number;
  readonly paint: string;
  /** Which series it belongs to. */
  readonly series: number;
  /** The rectangle an element takes, in values, for one that is an area, such as a cell. */
  readonly area?: {
    readonly x1: number;
    readonly x2: number;
    readonly y1: number;
    readonly y2: number;
    /** Whether it lies in the lower half of the drawing, so that what describes it goes above. */
    readonly isLow: boolean;
  };
}

export interface ChartDetailValue extends SeriesStyle {
  readonly value: string;
  readonly isActive: boolean;
}

/** The exact values shown for a place. */
export interface ChartDetailContent {
  readonly name: string;
  readonly at: string;
  readonly values: readonly ChartDetailValue[];
  /** Other things known of the element, which are no series and have no swatch. */
  readonly facts?: readonly { readonly label: string; readonly value: string }[];
  /** The sum the values are part of, in a chart that stacks them. */
  readonly total?: string;
}

/** What is read out on reaching a place. */
export interface ChartReading {
  readonly name: string;
  readonly at: string;
  readonly series: string;
  readonly value: string;
  readonly total?: string;
}

/**
 * The elements of one chart as a person explores them: a place is a position along x within a series. Everything a
 * kind of chart does its own way is here; focus, keys, detail and marks are the same for all.
 */
export interface ChartModel<Selection extends ChartSelection = ChartSelection> {
  readonly seriesCount: number;
  /** How many positions a series has. */
  countOf(series: number): number;
  /** The position of another series that goes with a place. */
  across(place: ChartPlace, series: number): number;
  /** What keeps naming the element of a place while the source moves on. */
  idOf(place: ChartPlace): number;
  /**
   * Where the element named `id` is now; the first position when it has left the source, and nowhere when the source
   * holds it but the chart is not showing it.
   */
  positionOf(id: number, series: number): number | undefined;
  /** The series of the element named `id`, where the series themselves move as the source does. */
  seriesOf?(id: number): number;
  read(place: ChartPlace): ChartReading;
  detail(place: ChartPlace): ChartDetailContent;
  spot(place: ChartPlace): ChartSpot;
  /** What to mark when a place is read: its own spot and, in charts that compare series at one x, the others. */
  spots(place: ChartPlace): readonly ChartSpot[];
  /** The element a pointer is on or nearest to, if any is within its reach. */
  pick(pointer: ChartPointer, scales: PlotScales): ChartPlace | undefined;
  selectionOf(place: ChartPlace): Selection | undefined;
  /** Where a selection is now, its row numbered as the source numbers rows now. */
  locate(selection: ChartSelection): ChartPlace | undefined;
}
