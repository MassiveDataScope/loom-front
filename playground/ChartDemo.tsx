import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  BarChart,
  Figure,
  Heatmap,
  Histogram,
  ScatterChart,
  StateTimeline,
  type ChartHandle,
  type ChartSelection,
  type ChartSeries,
  type ChartState,
  type ReferenceLine,
} from "../src/charts";
import { ApiError } from "../src/core";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../src/data";
import { Panel } from "../src/ui";
import { ChartDownload } from "./ChartDownload";
import { ChoiceGroup } from "./ChoiceGroup";
import { SpannedAreaChart, SpannedLineChart, SpannedRangeChart } from "./SpannedCharts";
import styles from "./playground.module.css";

const SAMPLES = [
  "One series",
  "Three series",
  "With gaps",
  "Reference line",
  "Live",
  "Empty",
  "Failed",
  "Long names",
] as const;
type Sample = (typeof SAMPLES)[number];
const KINDS = [
  "Line",
  "Area",
  "Bar",
  "Stacked",
  "Percent",
  "Horizontal",
  "Histogram",
  "Scatter",
  "Range",
  "Heatmap",
  "Timeline",
  "Figure",
] as const;
type Kind = (typeof KINDS)[number];
/** Few enough rows for each bar to be seen. */
const BARS = 12;
const BAR_KINDS: ReadonlySet<Kind> = new Set(["Bar", "Stacked", "Percent", "Horizontal"]);
const SERVICES = ["billing-reconciliation-nightly", "public-interface", "search-indexer", "notifications"] as const;
const REGIONS = ["North", "South", "East"] as const;

const HOURS = 72;
const LIVE_EVERY_MS = 250;
const START = Date.UTC(2026, 11, 1);
const COLUMNS: readonly JsonColumn[] = [
  { name: "at", type: "timestamp", isNullable: false },
  { name: "api", type: "float64" },
  { name: "worker", type: "float64" },
  { name: "cron", type: "float64" },
  { name: "slot", type: "utf8" },
  { name: "region", type: "utf8" },
  { name: "low", type: "float64" },
  { name: "high", type: "float64" },
  { name: "service", type: "utf8" },
];
const API: ChartSeries = { column: "api", label: "API" };
const THREE: readonly ChartSeries[] = [API, { column: "worker", label: "Worker" }, { column: "cron", label: "Cron" }];
const LONG: readonly ChartSeries[] = [
  { column: "api", label: "Requests_answered_by_the_public_interface_in_every_region_of_the_world" },
  { column: "worker", label: "Background jobs that were retried after a first attempt failed, all queues together" },
];
const TARGET: readonly ReferenceLine[] = [{ label: "Target", value: 150 }];
const HALF: readonly ReferenceLine[] = [{ label: "Half", value: 50 }];

/** Invented load readings, the same on every visit. */
class Readings {
  static rows(count: number, from = 0): JsonRow[] {
    return Array.from({ length: count }, (_, index) => Readings.row(from + index));
  }

  static row(hour: number): JsonRow {
    const wave = (period: number, height: number) => Math.round(height * Math.sin(hour / period) * 10) / 10;
    const api = 120 + wave(6, 60) + (hour % 7);
    return {
      at: new Date(START + hour * 3_600_000).toISOString(),
      api,
      low: Math.round((api - 25 - wave(4, 8)) * 10) / 10,
      high: Math.round((api + 30 + wave(5, 12)) * 10) / 10,
      service: SERVICES[hour % SERVICES.length]!,
      worker: 80 + wave(9, 30),
      cron: 40 + wave(3, 15),
      slot: `Slot ${hour + 1}`,
      region: REGIONS[hour % REGIONS.length]!,
    };
  }

  static table(rows: readonly JsonRow[]): JsonTable {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append(rows);
    return table;
  }

  static sourceOf(sample: Exclude<Sample, "Live">, hours = HOURS): TabularSource {
    if (sample === "Failed") {
      const table = Readings.table(Readings.rows(HOURS / 3));
      table.fail(ApiError.fromClientFailure("network_error", "The connection was lost"));
      return table;
    }
    const rows = sample === "Empty" ? [] : Readings.rows(hours);
    const table = Readings.table(sample === "With gaps" ? Readings.withGaps(rows) : rows);
    table.close("complete");
    return table;
  }

  static describe(picked: ChartSelection | undefined): string {
    if (!picked) return "nothing";
    if (picked.kind === "row") return `${picked.series}, row ${picked.row}`;
    return `from ${picked.from.toFixed(1)} to ${picked.to.toFixed(1)}, ${picked.count} rows`;
  }

  /**
   * Two stretches with no reading, and one reading alone between them; a stretch with no minimum and one row whose
   * minimum is above its maximum.
   */
  private static withGaps(rows: readonly JsonRow[]): JsonRow[] {
    return rows.map((row, hour) => ({
      ...row,
      ...(((hour >= 20 && hour < 30) || (hour >= 31 && hour < 36)) && { api: null }),
      ...(hour >= 45 && hour < 52 && { low: null }),
      ...(hour === 60 && { low: 400 }),
    }));
  }
}

const DAYS = ["Mon", "Tue", "Wed"] as const;
const GRID_COLUMNS: readonly JsonColumn[] = [
  { name: "hour", type: "utf8" },
  { name: "day", type: "utf8" },
  { name: "load", type: "float64" },
];

/** Readings by day and hour: one hour has no row and one a null. */
class DayGrid {
  static rows(sample: Sample): JsonRow[] {
    if (sample === "Empty") return [];
    const days = sample === "Long names" ? LONG.map(({ label }) => label) : DAYS;
    const rows = days.flatMap((day, at) =>
      Array.from({ length: 24 }, (_, hour) => ({
        hour: `${String(hour).padStart(2, "0")}h`,
        day,
        load: sample === "With gaps" && hour % 5 === 0 ? null : Math.round(50 + 45 * Math.sin((hour + at * 3) / 4)),
      })),
    );
    return rows.filter((_, at) => at !== 27);
  }

  static sourceOf(sample: Sample): TabularSource {
    const table = new JsonTable({ columns: GRID_COLUMNS });
    table.open();
    table.append(DayGrid.rows(sample));
    if (sample === "Failed") table.fail(ApiError.fromClientFailure("network_error", "The connection was lost"));
    else table.close("complete");
    return table;
  }
}

const STATES: readonly ChartState[] = [
  { value: "ok", label: "Succeeded", tone: "success", texture: "solid" },
  { value: "failed", label: "Failed", tone: "danger", texture: "diagonal" },
  { value: "running", label: "Running", tone: "info", texture: "dots" },
  { value: "retried", label: "Retried", tone: "warning", texture: "dense" },
];
const RUN_COLUMNS: readonly JsonColumn[] = [
  { name: "job", type: "utf8" },
  { name: "began", type: "timestamp" },
  { name: "ended", type: "timestamp" },
  { name: "status", type: "utf8" },
];
const NOW = START + 12 * 3_600_000;

/**
 * Job runs of a night: overlapping ones, one too short to see, one still running, one in a state nobody described
 * and, among the gaps, one that ends before it starts.
 */
class JobRuns {
  static rows(sample: Sample): JsonRow[] {
    if (sample === "Empty") return [];
    const run = (job: string, from: number, to: number | null, status: string): JsonRow => ({
      job: sample === "Long names" ? `${job}-${LONG[0]!.label}` : job,
      began: new Date(START + from * 3_600_000).toISOString(),
      ended: to === null ? null : new Date(START + to * 3_600_000).toISOString(),
      status,
    });
    return [
      run("extract", 0, 2.5, "ok"),
      run("transform", 2.5, 5, "failed"),
      run("transform", 4, 6.5, "retried"),
      run("publish", 6.5, 6.501, "ok"),
      run("extract", 4, 7, "ok"),
      run("publish", 7, 9, "skipped"),
      run("transform", 8, null, "running"),
      ...(sample === "With gaps" ? [run("publish", 11, 10, "ok")] : []),
    ];
  }

  static sourceOf(sample: Sample): TabularSource {
    const table = new JsonTable({ columns: RUN_COLUMNS });
    table.open();
    table.append(JobRuns.rows(sample));
    if (sample === "Failed") table.fail(ApiError.fromClientFailure("network_error", "The connection was lost"));
    else table.close("complete");
    return table;
  }
}

/** A table that receives one reading at a time while it is on screen. */
function useLiveReadings(isOn: boolean): LiveTable {
  const [table] = useState(() => {
    const live = new LiveTable({ columns: COLUMNS, maxRows: HOURS });
    live.open();
    live.append(Readings.rows(HOURS / 2));
    return live;
  });
  useEffect(() => {
    if (!isOn) return;
    let hour = HOURS / 2;
    const timer = setInterval(() => table.append([Readings.row(hour++)]), LIVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [isOn, table]);
  return table;
}

/** The latest reading of a source as a figure, with the readings before it as its trend. */
function LatestFigure({ source }: Readonly<{ source: TabularSource }>) {
  const { rowCount } = useSyncExternalStore(source.subscribe, source.getSnapshot);
  const column = source.columns.findIndex(({ name }) => name === "api");
  const trend = Array.from({ length: rowCount }, (_, row) => source.numberAt(row, column));
  const [now, before] = [trend.at(-1), trend.at(-2)];
  const moved = typeof now === "number" && typeof before === "number" ? now - before : undefined;
  return (
    <Figure
      label="API load now"
      value={rowCount === 0 ? "No reading" : source.cell(rowCount - 1, column).fullText()}
      {...(moved !== undefined && {
        change: `${moved > 0 ? "+" : ""}${moved.toFixed(1)}`,
        comparedTo: "against the hour before",
        tone: moved > 0 ? "bad" : "good",
      })}
      trend={trend}
    />
  );
}

/** The rows of a sample, one source for each, so that a chart keeps its own from one render to another. */
function useSampleSource(sample: Sample, kind: Kind): TabularSource {
  const live = useLiveReadings(sample === "Live");
  const [fixed] = useState(() => new Map<string, TabularSource>());
  if (sample === "Live") return live;
  const hours = BAR_KINDS.has(kind) ? BARS : HOURS;
  const key = `${hours}/${sample}`;
  const source = fixed.get(key) ?? Readings.sourceOf(sample, hours);
  fixed.set(key, source);
  return source;
}

/** Every kind of chart over every kind of rows it has to cope with. */
export function ChartDemo() {
  const [kind, setKind] = useState<Kind>("Line");
  const [sample, setSample] = useState<Sample>("One series");
  const [picked, setPicked] = useState<ChartSelection>();
  const source = useSampleSource(sample, kind);
  const drawing = useRef<ChartHandle>(null);
  const [grids] = useState(() => new Map<Sample, TabularSource>());
  const [runs] = useState(() => new Map<Sample, TabularSource>());
  const series = sample === "Three series" || sample === "Live" ? THREE : sample === "Long names" ? LONG : [API];
  const common = {
    source,
    ref: drawing,
    ...(picked && { selection: picked }),
    ...(sample === "Live" && { status: { kind: "running" as const } }),
  };
  const references = sample === "Reference line" ? TARGET : [];
  const choose = (next: () => void) => {
    next();
    setPicked(undefined);
  };

  const chart = () => {
    const key = `${kind}/${sample}`;
    switch (kind) {
      case "Line":
        return (
          <SpannedLineChart
            key={key}
            {...common}
            label="Load over time"
            x="at"
            series={series}
            references={references}
            onSelect={setPicked}
          />
        );
      case "Area":
        return (
          <SpannedAreaChart
            key={key}
            {...common}
            label="Load volume"
            x="at"
            series={series}
            references={references}
            onSelect={setPicked}
          />
        );
      case "Bar":
        return (
          <BarChart
            key={key}
            {...common}
            label="Load by slot"
            category="slot"
            series={series}
            references={references}
            onSelect={setPicked}
          />
        );
      case "Stacked":
      case "Percent":
        return (
          <BarChart
            key={key}
            {...common}
            label={kind === "Stacked" ? "Load piled by slot" : "Load shares by slot"}
            category="slot"
            series={series.length > 1 ? series : THREE}
            layout={kind === "Stacked" ? "stacked" : "percent"}
            references={kind === "Percent" && references.length > 0 ? HALF : references}
            onSelect={setPicked}
          />
        );
      case "Horizontal":
        return (
          <BarChart
            key={key}
            {...common}
            label="Load by service"
            category="service"
            series={series}
            orientation="horizontal"
            height={360}
            references={references}
            onSelect={setPicked}
          />
        );
      case "Range":
        return (
          <SpannedRangeChart
            key={key}
            {...common}
            label="Load range over time"
            x="at"
            typical="api"
            min="low"
            max="high"
            references={references}
            onSelect={setPicked}
          />
        );
      case "Heatmap":
        return (
          <Heatmap
            key={key}
            {...common}
            source={grids.get(sample) ?? grids.set(sample, DayGrid.sourceOf(sample)).get(sample)!}
            label="Load by day and hour"
            x="hour"
            y="day"
            value="load"
            onSelect={setPicked}
          />
        );
      case "Timeline":
        return (
          <StateTimeline
            key={key}
            {...common}
            source={runs.get(sample) ?? runs.set(sample, JobRuns.sourceOf(sample)).get(sample)!}
            label="Job runs"
            lane="job"
            start="began"
            end="ended"
            state="status"
            states={STATES}
            now={NOW}
            onSelect={setPicked}
          />
        );
      case "Figure":
        return <LatestFigure key={key} source={common.source} />;
      case "Histogram":
        return <Histogram key={key} {...common} label="Spread of API load" value="api" onSelect={setPicked} />;
      case "Scatter":
        return (
          <ScatterChart
            key={key}
            {...common}
            label="API against worker load"
            x="api"
            y="worker"
            group="region"
            onSelect={setPicked}
          />
        );
    }
  };

  return (
    <Panel title="Charts">
      <div className={styles.stack}>
        <ChoiceGroup label="Kind" choices={KINDS} chosen={kind} onChoose={(next) => choose(() => setKind(next))} />
        <ChoiceGroup
          label="Sample"
          choices={SAMPLES}
          chosen={sample}
          onChoose={(next) => choose(() => setSample(next))}
        />
        {chart()}
        {kind === "Figure" ? null : <ChartDownload chart={drawing} />}
        <p>Picked: {Readings.describe(picked)}</p>
      </div>
    </Panel>
  );
}
