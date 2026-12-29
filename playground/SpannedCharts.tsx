import { useState } from "react";
import {
  AreaChart,
  LineChart,
  RangeChart,
  type AreaChartProps,
  type ChartSpan,
  type LineChartProps,
  type RangeChartProps,
} from "../src/charts";

/** The span a person has asked of one chart, kept for as long as it is on screen. */
function useSpan() {
  const [span, setSpan] = useState<ChartSpan | null>(null);
  return { span, onSpanChange: setSpan };
}

/** The charts over a continuous x, each keeping the span asked of it. */
export function SpannedLineChart(props: Readonly<LineChartProps>) {
  return <LineChart {...props} {...useSpan()} />;
}

export function SpannedAreaChart(props: Readonly<AreaChartProps>) {
  return <AreaChart {...props} {...useSpan()} />;
}

export function SpannedRangeChart(props: Readonly<RangeChartProps>) {
  return <RangeChart {...props} {...useSpan()} />;
}
