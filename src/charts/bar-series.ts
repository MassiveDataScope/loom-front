import type { BarModel } from "./bar-model.js";
import type { BarLayout } from "./bar-stack.js";
import { GroupedBarModel } from "./grouped-bar-model.js";
import type { ChartLabels } from "./labels.js";
import { PercentBarModel } from "./percent-bar-model.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { StackedBarModel } from "./stacked-bar-model.js";

/** The rows of a bar chart and the styles of their series, in whichever way the bars of a row lie. */
export class BarSeries<Style extends SeriesStyle = SeriesStyle> {
  constructor(
    readonly data: SeriesData,
    readonly styles: readonly Style[],
    /** Rows that left the source before the first one it holds. */
    private readonly firstRow: number,
  ) {}

  modelFor(layout: BarLayout, labels: ChartLabels): BarModel {
    switch (layout) {
      case "grouped":
        return new GroupedBarModel(this.data, this.styles, this.firstRow);
      case "stacked":
        return new StackedBarModel(this.data, this.styles, this.firstRow, labels);
      case "percent":
        return new PercentBarModel(this.data, this.styles, this.firstRow, labels);
    }
  }
}
