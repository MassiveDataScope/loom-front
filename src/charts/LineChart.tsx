import type { ChartProps } from "./chart-props.js";
import { XyChart, type XyChartProps } from "./XyChart.js";
import type { RowSelection } from "./series.js";

export type LineChartProps = ChartProps<RowSelection> & XyChartProps;

/** Values over x, one line per series, with a gap wherever a value is missing. */
export function LineChart(props: Readonly<LineChartProps>) {
  return <XyChart {...props} isFilled={false} />;
}
