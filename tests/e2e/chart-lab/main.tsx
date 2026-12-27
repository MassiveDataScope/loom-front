import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "../../../src/ui/tokens.css";
import { AreaChart, BarChart, Histogram, LineChart, ScatterChart, type ChartSelection } from "../../../src/charts";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow } from "../../../src/data";

const BIG_ROWS = 100_000;
const LIVE_ROWS = 5000;
const EVENT_EVERY_MS = 10;

const COLUMNS: readonly JsonColumn[] = [
  { name: "step", type: "int64" },
  { name: "value", type: "float64" },
  { name: "other", type: "float64" },
  { name: "name", type: "utf8" },
  { name: "at", type: "timestamp" },
];
const NAMES = [
  "A_category_name_far_too_long_to_sit_under_one_bar",
  "Another one, also much longer than the room it gets",
  "Short",
];

const rowAt = (step: number): JsonRow => ({
  step,
  value: 1_000_000 + 100_000 * Math.sin(step / 40) + (step % 97) * 1000,
  other: (step * 7919) % 5003,
  name: NAMES[step % NAMES.length]!,
  at: new Date(Date.UTC(2026, 0, 1) + step * 3_600_000).toISOString(),
});

const tableOf = (rows: readonly JsonRow[]) => {
  const table = new JsonTable({ columns: COLUMNS });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
};

const root = createRoot(document.getElementById("root")!);
const show = (chart: React.ReactNode) => flushSync(() => root.render(<main>{chart}</main>));
const series = [{ column: "value", label: "Value", color: 1 as const }];

function hasSeriesPixels(): boolean {
  return [...document.querySelectorAll("canvas")].some((canvas) => {
    if (canvas.width === 0) return false;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 3]! >= 100 && data[at + 2]! - data[at]! >= 80) return true;
    }
    return false;
  });
}

/** Flat but for one value far above and one far below, which a reduction must not lose. */
function drawBig(): () => Promise<number> {
  const table = tableOf(
    Array.from({ length: BIG_ROWS }, (_, step) => ({
      ...rowAt(step),
      value: step === 33_333 ? 1000 : step === 66_667 ? -1000 : step % 2,
    })),
  );
  return async () => {
    const start = performance.now();
    show(<LineChart source={table} label="Big" x="step" series={series} />);
    // Timed until the series' blue can be read back from a canvas, and one frame more so that it is on screen.
    while (!hasSeriesPixels()) await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return performance.now() - start;
  };
}

/** A full live table that receives a hundred rows a second. */
function runLive(kind: string): () => Promise<{ events: number; mostRows: number }> {
  const table = new LiveTable({ columns: COLUMNS, maxRows: LIVE_ROWS });
  table.open();
  table.append(Array.from({ length: LIVE_ROWS }, (_, step) => rowAt(step)));
  show(
    kind === "scatter" ? (
      <ScatterChart source={table} label="Live" x="step" y="other" status={{ kind: "running" }} />
    ) : (
      <LineChart source={table} label="Live" x="step" series={series} status={{ kind: "running" }} />
    ),
  );
  return () => {
    let step = LIVE_ROWS;
    let mostRows = 0;
    const started = performance.now();
    // Counted by the clock, so that a late timer sends what it owes.
    const timer = setInterval(() => {
      const due = LIVE_ROWS + Math.floor((performance.now() - started) / EVENT_EVERY_MS);
      while (step < due) table.append([rowAt(step++)]);
      mostRows = Math.max(mostRows, table.getSnapshot().rowCount);
    }, EVENT_EVERY_MS);
    Object.assign(window, {
      stop: () => {
        clearInterval(timer);
        return { events: step - LIVE_ROWS, mostRows };
      },
    });
    return Promise.resolve({ events: 0, mostRows: 0 });
  };
}

/** Every kind with names and numbers that do not fit. */
function showLabels(): void {
  const few = tableOf(Array.from({ length: 12 }, (_, step) => rowAt(step)));
  const many = tableOf(Array.from({ length: 300 }, (_, step) => rowAt(step)));
  const common = { label: "Readings" };
  show(
    <>
      <LineChart {...common} source={many} x="at" series={series} />
      <AreaChart {...common} source={many} x="value" series={series} />
      <BarChart {...common} source={few} category="name" series={series} />
      <Histogram {...common} source={many} value="value" binCount={20} />
      <ScatterChart {...common} source={many} x="value" y="other" group="name" />
    </>,
  );
}

/** One chart over readings that read like real ones, for looking at. */
function showSample(kind: string): void {
  const table = new JsonTable({
    columns: [
      { name: "hour", type: "timestamp" },
      { name: "region", type: "utf8" },
      { name: "api", type: "float64" },
      { name: "worker", type: "float64" },
      { name: "cron", type: "float64" },
    ],
  });
  const count = kind === "bar" ? 5 : kind === "scatter" ? 120 : kind === "histogram" ? 240 : 48;
  const regions = ["North", "South", "East", "West", "Centre"];
  const noise = (step: number, size: number) => ((Math.sin(step * 12.9898) * 43758.5453) % 1) * size;
  table.open();
  table.append(
    Array.from({ length: count }, (_, step) => {
      const api = Math.round((120 + 60 * Math.sin(step / 6) + noise(step, 30)) * 10) / 10;
      return {
        hour: new Date(Date.UTC(2026, 11, 1) + step * 3_600_000).toISOString(),
        region: regions[step % (kind === "scatter" ? 4 : regions.length)]!,
        api: kind === "histogram" && step % 40 === 0 ? null : api,
        worker:
          Math.round((80 + 30 * Math.sin(step / 9) + (kind === "scatter" ? api / 3 + noise(step + 7, 25) : 0)) * 10) /
          10,
        cron: kind === "bar" ? [-35, 20, -10, 45, 15][step]! : Math.round((40 + 15 * Math.sin(step / 3)) * 10) / 10,
      };
    }),
  );
  table.close("complete");
  const three = [
    { column: "api", label: "API" },
    { column: "worker", label: "Worker" },
    { column: "cron", label: "Cron" },
  ];
  const common = { source: table, label: "Readings", onSelect: select };
  const target = [{ label: "Target", value: 150 }];
  function select(selection: ChartSelection) {
    flushSync(() => draw(selection));
  }
  function draw(selection?: ChartSelection) {
    const props = { ...common, ...(selection && { selection }) };
    const charts = {
      line: <LineChart {...props} x="hour" series={three} references={target} />,
      area: <AreaChart {...props} x="hour" series={three} />,
      bar: <BarChart {...props} category="region" series={three} />,
      histogram: <Histogram {...props} value="api" />,
      scatter: <ScatterChart {...props} x="api" y="worker" group="region" />,
    };
    root.render(<main>{charts[kind as keyof typeof charts]}</main>);
  }
  draw();
}

const [mode, kind] = location.hash.slice(1).split("-");
if (mode === "big") Object.assign(window, { draw: drawBig() });
else if (mode === "live") Object.assign(window, { start: runLive(kind ?? "line") });
else if (mode === "show") showSample(kind ?? "line");
else showLabels();
