import type { Ref } from "react";
import type { TabularSource } from "../data/index.js";
import type { GridStatusInput } from "../grid/shown-status.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSelection } from "./series.js";

/** What a host can ask of a chart through its `ref`. */
export interface ChartHandle {
  /**
   * The chart as a PNG: its title, drawing, legend, reference values, notes and notices, in the current theme, at the
   * screen's pixel ratio. Neither the focus, the detail, the selection nor the table.
   *
   * `null` while nothing is drawn, the drawing is of rows from before (the chart dims it), or the chart is not on
   * screen: `display: none`, `visibility: hidden` or no size. A transparent chart still gives its image, and a legend or
   * a note the page hides is still in it: away from the page, the drawing needs them to be read.
   *
   * @throws Error, as a rejection, when the browser cannot encode what was drawn.
   */
  toImage(): Promise<Blob | null>;
}

/** What every chart takes. */
export interface ChartProps<Selection extends ChartSelection> {
  /** The rows to draw: a `JsonTable`, a `LiveTable`, a `ResultBuffer` or any other source. */
  readonly source: TabularSource;
  /** Accessible name of the chart. */
  readonly label: string;
  /** Block size of the plot, in pixels. */
  readonly height?: number;
  /** The host's view of the execution; without it, the source's own state is shown. */
  readonly status?: GridStatusInput;
  readonly labels?: Partial<ChartLabels> | undefined;
  readonly onSelect?: (selection: Selection) => void;
  /** The selection to mark, typically the last one `onSelect` gave. */
  readonly selection?: ChartSelection;
  readonly ref?: Ref<ChartHandle>;
}
