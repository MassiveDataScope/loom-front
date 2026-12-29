import type { BarModel } from "./bar-model.js";
import type { BarLayout } from "./bar-stack.js";
import { GroupedBarModel } from "./grouped-bar-model.js";
import type { ChartLabels } from "./labels.js";
import { PercentBarModel } from "./percent-bar-model.js";
import type { SeriesData } from "./series-data.js";
import type { SeriesStyle } from "./series-palette.js";
import { StackedBarModel } from "./stacked-bar-model.js";

/** The model of each way the bars of a row lie. */
export class BarModels {
  static of(
    data: SeriesData,
    styles: readonly SeriesStyle[],
    firstRow: number,
    layout: BarLayout,
    labels: ChartLabels,
  ): BarModel {
    switch (layout) {
      case "grouped":
        return new GroupedBarModel(data, styles, firstRow);
      case "stacked":
        return new StackedBarModel(data, styles, firstRow, labels);
      case "percent":
        return new PercentBarModel(data, styles, firstRow, labels);
    }
  }
}
