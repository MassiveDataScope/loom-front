import { createRef, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import "../../../src/ui/tokens.css";
import { BarChart, Heatmap, Histogram, LineChart, StateTimeline, type ChartHandle } from "../../../src/charts";
import { JsonTable } from "../../../src/data";

const LONG = `Response time of the billing reconciliation, ${"by hour and region ".repeat(12)}${"x".repeat(120)}`;

const table = new JsonTable({
  columns: [
    { name: "name", type: "utf8" },
    { name: "a", type: "float64" },
    { name: "b", type: "float64" },
    { name: "began", type: "timestamp" },
    { name: "ended", type: "timestamp" },
  ],
});
table.open();
table.append(
  ["north", "south", "east", "west"].map((name, at) => ({
    name,
    a: at + 2,
    b: at === 2 ? null : 4,
    began: new Date(Date.UTC(2026, 0, 1, at)).toISOString(),
    ended: new Date(Date.UTC(2026, 0, 1, at + 1)).toISOString(),
  })),
);
table.close("complete");
const empty = new JsonTable({ columns: [{ name: "a", type: "float64" }] });

const series = [
  { column: "a", label: "Alpha" },
  { column: "b", label: "Beta" },
];
const states = [
  { value: "north", label: "Healthy", tone: "success", texture: "solid" },
  { value: "south", label: "Degraded", tone: "warning", texture: "diagonal" },
  { value: "east", label: "Failing", tone: "danger", texture: "dense" },
  { value: "west", label: "Paused", tone: "neutral", texture: "dots" },
] as const;

const refs: Record<string, RefObject<ChartHandle | null>> = Object.fromEntries(
  ["bar", "long", "line", "histogram", "heatmap", "timeline", "arabic", "arabicBars", "idle"].map((name) => [
    name,
    createRef<ChartHandle>(),
  ]),
);
Object.assign(window, { charts: refs });

createRoot(document.getElementById("root")!).render(
  <>
    <BarChart ref={refs.bar} source={table} label="Bars" category="name" series={series} />
    <BarChart
      ref={refs.long}
      source={table}
      label={LONG}
      category="name"
      series={series}
      references={[{ label: "Goal", value: 3 }]}
      status={{ kind: "truncated", message: "only the first rows" }}
    />
    <LineChart ref={refs.line} source={table} label="Line" x="a" series={series} />
    <Histogram ref={refs.histogram} source={table} label="Spread" value="b" />
    <Heatmap ref={refs.heatmap} source={table} label="Heat" x="name" y="b" value="a" />
    <StateTimeline
      ref={refs.timeline}
      source={table}
      label="States"
      lane="name"
      start="began"
      end="ended"
      state="name"
      states={states}
    />
    <div dir="rtl" lang="ar">
      <Histogram
        ref={refs.arabic}
        source={table}
        label="زمن الاستجابة خلال 24 ساعة (المنطقة 3): 95% من الطلبات!"
        value="b"
        status={{ kind: "truncated", message: "أول 1,000 صف فقط." }}
        labels={{
          truncated: "بيانات جزئية: عرض 4 صفوف",
          excluded: (rows) => `استُبعد ${rows} صف (بلا قيمة).`,
        }}
      />
      <BarChart
        ref={refs.arabicBars}
        source={table}
        label="الطلبات حسب المنطقة، 2026."
        category="name"
        series={[
          { column: "a", label: "الناجحة (200)" },
          { column: "b", label: "الفاشلة: 5%" },
        ]}
        references={[{ label: "الهدف", value: 3 }]}
      />
    </div>
    <Histogram ref={refs.idle} source={empty} label="Idle" value="a" />
  </>,
);
