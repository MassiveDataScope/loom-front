import type { ChartProps } from "./chart-props.js";
import { XyChart, type XyChartProps } from "./XyChart.js";
import type { RowSelection } from "./series.js";

export type AreaChartProps = ChartProps<RowSelection> & XyChartProps;

/**
 * Values over x as translucent areas from zero, one per series, each with its line on top. Areas overlap: they are not
 * added up.
 */
export function AreaChart(props: Readonly<AreaChartProps>) {
  return <XyChart {...props} isFilled />;
}
