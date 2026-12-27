import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import {
  AreaChart,
  BarChart,
  Figure,
  Heatmap,
  Histogram,
  LineChart,
  RangeChart,
  ScatterChart,
  StateTimeline,
} from "../../../src/charts";
import { JsonTable } from "../../../src/data";

/** A name that would run if it were ever read as markup. */
const HOSTILE = "<img src=x onerror=alert(1)>";

const table = new JsonTable({
  columns: [
    { name: "step", type: "int64" },
    { name: "a", type: "float64" },
    { name: "b", type: "float64" },
    { name: "name", type: "utf8" },
    { name: "low", type: "float64" },
    { name: "high", type: "float64" },
    { name: "began", type: "timestamp" },
    { name: "ended", type: "timestamp" },
  ],
});
table.open();
table.append(
  Array.from({ length: 200 }, (_, step) => ({
    step,
    a: step % 17,
    b: step === 50 ? null : step % 29,
    name: step % 2 ? "Beta" : HOSTILE,
    low: (step % 17) - 2,
    high: (step % 17) + 3,
    began: new Date(Date.UTC(2026, 0, 1) + step * 60_000).toISOString(),
    ended: step % 40 === 39 ? null : new Date(Date.UTC(2026, 0, 1) + (step + (step % 5)) * 60_000).toISOString(),
  })),
);
table.close("complete");

const series = [
  { column: "a", label: HOSTILE },
  { column: "b", label: "Beta" },
];
const references = [{ label: "Goal", value: 12 }];
const common = { source: table, label: "Readings" };

const CHARTS = {
  line: <LineChart {...common} x="step" series={series} references={references} />,
  area: <AreaChart {...common} x="step" series={series} references={references} />,
  bar: <BarChart {...common} category="name" series={series} references={references} />,
  histogram: <Histogram {...common} value="b" />,
  scatter: <ScatterChart {...common} x="a" y="b" group="name" />,
  timeline: (
    <StateTimeline
      {...common}
      lane="name"
      start="began"
      end="ended"
      state="name"
      states={[{ value: HOSTILE, label: HOSTILE, tone: "danger", texture: "diagonal" }]}
    />
  ),
  heatmap: <Heatmap {...common} x="name" y="step" value="a" />,
  stacked: <BarChart {...common} category="name" series={series} layout="stacked" />,
  percent: <BarChart {...common} category="name" series={series} layout="percent" />,
  horizontal: <BarChart {...common} category="name" series={series} orientation="horizontal" />,
  range: <RangeChart {...common} x="step" typical="a" min="low" max="high" references={references} />,
  refused: <BarChart {...common} category="name" series={[{ column: "low", label: HOSTILE }]} layout="stacked" />,
  figure: <Figure label={HOSTILE} value="1" change={HOSTILE} comparedTo={HOSTILE} tone="bad" trend={[1, null, 3]} />,
};

createRoot(document.getElementById("root")!).render(
  <main>
    <h1>Strict chart</h1>
    {CHARTS[(location.hash.slice(1) || "line") as keyof typeof CHARTS]}
  </main>,
);
