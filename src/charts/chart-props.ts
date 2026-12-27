import type { TabularSource } from "../data/index.js";
import type { GridStatusInput } from "../grid/shown-status.js";
import type { ChartLabels } from "./labels.js";
import type { ChartSelection } from "./series.js";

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
  readonly labels?: Partial<ChartLabels>;
  readonly onSelect?: (selection: Selection) => void;
  /** The selection to mark, typically the last one `onSelect` gave. */
  readonly selection?: ChartSelection;
}
