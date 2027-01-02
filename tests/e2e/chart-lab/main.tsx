import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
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
  type ChartSelection,
} from "../../../src/charts";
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

/** @param isDrawn - Whether a pixel, as red, green, blue and alpha, is one of the data's. */
function hasSeriesPixels(
  isDrawn = (red: number, _green: number, blue: number, alpha: number) => alpha >= 100 && blue - red >= 80,
): boolean {
  return [...document.querySelectorAll("canvas")].some((canvas) => {
    if (canvas.width === 0) return false;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    for (let at = 0; at < data.length; at += 4) {
      if (isDrawn(data[at]!, data[at + 1]!, data[at + 2]!, data[at + 3]!)) return true;
    }
    return false;
  });
}

/** As a line, flat but for one value far above and one far below, which a reduction must not lose. */
function drawBig(kind = "line"): () => Promise<number> {
  const table = tableOf(
    Array.from({ length: BIG_ROWS }, (_, step) => ({
      ...rowAt(step),
      value: step === 33_333 ? 1000 : step === 66_667 ? -1000 : step % 2,
    })),
  );
  return async () => {
    const start = performance.now();
    show(
      kind === "scatter" ? (
        <ScatterChart source={table} label="Big" x="step" y="other" />
      ) : (
        <LineChart source={table} label="Big" x="step" series={series} />
      ),
    );
    // A lone group of points is drawn in ink, as the labels are, and in the same pass.
    const isInk = (_red: number, _green: number, _blue: number, alpha: number) => alpha === 255;
    // Timed until the series can be read back from a canvas, and one frame more so that it is on screen.
    while (!hasSeriesPixels(kind === "scatter" ? isInk : undefined)) await new Promise(requestAnimationFrame);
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

/** The kinds that came later, with names that do not fit: categories down the side among them. */
function showMoreLabels(): void {
  const few = tableOf(Array.from({ length: 12 }, (_, step) => rowAt(step)));
  const many = tableOf(Array.from({ length: 300 }, (_, step) => rowAt(step)));
  const common = { label: "Readings" };
  const two = [...series, { column: "other", label: "Other" }];
  show(
    <>
      <BarChart {...common} source={few} category="name" series={two} orientation="horizontal" />
      <BarChart {...common} source={few} category="name" series={two} layout="percent" />
      <BarChart {...common} source={few} category="at" series={two} layout="stacked" />
      <RangeChart {...common} source={many} x="at" typical="value" min="other" max="value" />
      <Figure label={NAMES[0]!} value="12,345,678,901,234.5" change="+12%" comparedTo={NAMES[1]!} tone="good" />
    </>,
  );
}

const SERVICES = [
  "billing-reconciliation-nightly",
  "public-interface",
  "search-indexer-of-documents",
  "notifications",
  "exports",
];

/** Rows for the later kinds: counts to pile, long names to lay across and a band with a hole and a bad row. */
function showMore(kind: string): void {
  const table = new JsonTable({
    columns: [
      { name: "hour", type: "timestamp" },
      { name: "service", type: "utf8" },
      { name: "read", type: "float64" },
      { name: "write", type: "float64" },
      { name: "upkeep", type: "float64" },
      { name: "typical", type: "float64" },
      { name: "low", type: "float64" },
      { name: "high", type: "float64" },
    ],
  });
  table.open();
  table.append(
    Array.from({ length: kind === "range" ? 48 : 5 }, (_, step) => {
      const typical = Math.round(210 + 60 * Math.sin(step / 6) + ((step * 7) % 11) * 3);
      return {
        hour: new Date(Date.UTC(2026, 11, 1) + step * 3_600_000).toISOString(),
        service: SERVICES[step % SERVICES.length]!,
        read: [42, 45, 51, 0, 58][step % 5]!,
        write: [18, 17, 22, 26, 27][step % 5]!,
        upkeep: step === 2 ? null : [9, 12, 10, 14, 11][step % 5]!,
        typical,
        low: step >= 20 && step < 24 ? null : typical - 50 - (step % 5) * 4,
        high: step === 36 ? typical - 90 : typical + 70 + (step % 7) * 9,
      };
    }),
  );
  table.close("complete");
  const three = [
    { column: "read", label: "Read" },
    { column: "write", label: "Write" },
    { column: "upkeep", label: "Upkeep" },
  ];
  const common = { source: table, label: "Readings", onSelect: select };
  function select(selection: ChartSelection) {
    flushSync(() => draw(selection));
  }
  function draw(selection?: ChartSelection) {
    const props = { ...common, ...(selection && { selection }) };
    const bars = { ...props, category: "service", series: three };
    const charts = {
      stacked: <BarChart {...bars} layout="stacked" />,
      percent: <BarChart {...bars} layout="percent" />,
      horizontal: <BarChart {...bars} orientation="horizontal" height={320} />,
      range: (
        <RangeChart
          {...props}
          x="hour"
          typical="typical"
          min="low"
          max="high"
          references={[{ label: "Goal", value: 300 }]}
        />
      ),
      figure: (
        <>
          <Figure label="Queries today" value="128.4k" change="+12%" comparedTo="against yesterday" trend={TREND} />
          <Figure
            label="Typical duration"
            value="212 ms"
            change="-8%"
            comparedTo="against yesterday"
            tone="good"
            trend={[260, 255, 248, 250, 240, null, 231, 236, 228, 222, 218, 212]}
          />
          <Figure
            label="Failures"
            value="0.4%"
            change="+0.1 points"
            comparedTo="against yesterday"
            tone="bad"
            trend={[3, 2, 3, 2, 4, 3, 2, 3, 3, 2, 3, 4]}
          />
          <Figure label="Data read" value="3.1 TB" />
        </>
      ),
    };
    root.render(<main>{charts[kind as keyof typeof charts]}</main>);
  }
  draw();
}

/** A square grid of this side, with some cells that have no row and some a null. */
function gridRows(side: number): JsonRow[] {
  return Array.from({ length: side * side }, (_, at) => {
    const [column, row] = [at % side, Math.floor(at / side)];
    const value = Math.round(50 + 40 * Math.sin(column / 4) * Math.cos(row / 3) + ((column * 7 + row * 13) % 10));
    return { hour: `${column}h`, day: `Day ${row + 1}`, count: at % 41 === 7 ? null : value };
  }).filter((_, at) => at % 53 !== 11);
}

function gridTable(rows: readonly JsonRow[]): JsonTable {
  const table = new JsonTable({
    columns: [
      { name: "hour", type: "utf8" },
      { name: "day", type: "utf8" },
      { name: "count", type: "float64" },
    ],
  });
  table.open();
  table.append(rows);
  table.close("complete");
  return table;
}

/** A week of hours, for looking at. */
function showHeatmap(): void {
  const table = gridTable(gridRows(12));
  const draw = (selection?: ChartSelection) =>
    root.render(
      <main>
        <Heatmap
          source={table}
          label="Readings"
          x="hour"
          y="day"
          value="count"
          height={360}
          onSelect={(picked) => flushSync(() => draw(picked))}
          {...(selection && { selection })}
        />
      </main>,
    );
  draw();
}

/** A hundred by a hundred cells, timed until their colour can be read back. */
function drawGrid(): () => Promise<number> {
  const table = gridTable(gridRows(100));
  return async () => {
    const start = performance.now();
    show(<Heatmap source={table} label="Big" x="hour" y="day" value="count" />);
    // The violet of the steps is fainter than that of a series.
    const isStep = (red: number, _green: number, blue: number, alpha: number) => alpha === 255 && blue - red >= 40;
    while (!hasSeriesPixels(isStep)) await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return performance.now() - start;
  };
}

/** Runs that overlap, one too short to see, one still running and one in a state nobody described. */
function showTimeline(): void {
  const at = (hour: number | null) => (hour === null ? null : new Date(Date.UTC(2026, 11, 1) + hour * 3_600_000));
  const runs = [
    ["extract", 0, 2.5, "ok"],
    ["transform", 2.5, 5, "failed"],
    ["transform", 4, 6.5, "retried"],
    ["publish", 6.5, 6.501, "ok"],
    ["extract", 4, 7, "ok"],
    ["publish", 7, 9, "skipped"],
    ["transform", 8, null, "running"],
    ["billing-reconciliation-nightly", 1, 9.5, "ok"],
  ] as const;
  const table = new JsonTable({
    columns: [
      { name: "job", type: "utf8" },
      { name: "began", type: "timestamp" },
      { name: "ended", type: "timestamp" },
      { name: "status", type: "utf8" },
    ],
  });
  table.open();
  table.append(
    runs.map(([job, from, to, status]) => ({
      job,
      began: at(from)!.toISOString(),
      ended: at(to)?.toISOString() ?? null,
      status,
    })),
  );
  table.close("complete");
  const draw = (selection?: ChartSelection) =>
    root.render(
      <main>
        <StateTimeline
          source={table}
          label="Readings"
          lane="job"
          start="began"
          end="ended"
          state="status"
          states={[
            { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
            { value: "failed", label: "Failed", tone: "danger", texture: "diagonal" },
            { value: "running", label: "Running", tone: "info", texture: "dots" },
            { value: "retried", label: "Retried", tone: "warning", texture: "dense" },
          ]}
          now={Date.UTC(2026, 11, 1, 11)}
          onSelect={(picked) => flushSync(() => draw(picked))}
          {...(selection && { selection })}
        />
      </main>,
    );
  draw();
}

const TREND = [70, 74, 72, 80, 78, 86, 90, 88, 97, 101, 110, 128];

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
if (mode === "big") Object.assign(window, { draw: drawBig(kind) });
else if (mode === "live") Object.assign(window, { start: runLive(kind ?? "line") });
else if (mode === "show") showSample(kind ?? "line");
else if (mode === "more") showMore(kind ?? "stacked");
else if (mode === "morelabels") showMoreLabels();
else if (mode === "heatmap") showHeatmap();
else if (mode === "timeline") showTimeline();
else if (mode === "grid") Object.assign(window, { draw: drawGrid() });
else showLabels();
