import { useEffect, useState } from "react";
import {
  AreaChart,
  BarChart,
  Histogram,
  LineChart,
  ScatterChart,
  type ChartSelection,
  type ChartSeries,
  type ReferenceLine,
} from "../src/charts";
import { ApiError } from "../src/core";
import { JsonTable, LiveTable, type JsonColumn, type JsonRow, type TabularSource } from "../src/data";
import { Panel } from "../src/ui";
import { ChoiceGroup } from "./ChoiceGroup";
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
const KINDS = ["Line", "Area", "Bar", "Histogram", "Scatter"] as const;
type Kind = (typeof KINDS)[number];
/** Few enough rows for each bar to be seen. */
const BARS = 12;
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
];
const API: ChartSeries = { column: "api", label: "API" };
const THREE: readonly ChartSeries[] = [API, { column: "worker", label: "Worker" }, { column: "cron", label: "Cron" }];
const LONG: readonly ChartSeries[] = [
  { column: "api", label: "Requests_answered_by_the_public_interface_in_every_region_of_the_world" },
  { column: "worker", label: "Background jobs that were retried after a first attempt failed, all queues together" },
];
const TARGET: readonly ReferenceLine[] = [{ label: "Target", value: 150 }];

/** Invented load readings, the same on every visit. */
class Readings {
  static rows(count: number, from = 0): JsonRow[] {
    return Array.from({ length: count }, (_, index) => Readings.row(from + index));
  }

  static row(hour: number): JsonRow {
    const wave = (period: number, height: number) => Math.round(height * Math.sin(hour / period) * 10) / 10;
    return {
      at: new Date(START + hour * 3_600_000).toISOString(),
      api: 120 + wave(6, 60) + (hour % 7),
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

  /** Two stretches with no reading, and one reading alone between them. */
  private static withGaps(rows: readonly JsonRow[]): JsonRow[] {
    return rows.map((row, hour) =>
      (hour >= 20 && hour < 30) || (hour >= 31 && hour < 36) ? { ...row, api: null } : row,
    );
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

/** Every kind of chart over every kind of rows it has to cope with. */
export function ChartDemo() {
  const [kind, setKind] = useState<Kind>("Line");
  const [sample, setSample] = useState<Sample>("One series");
  const [picked, setPicked] = useState<ChartSelection>();
  const live = useLiveReadings(sample === "Live");
  const [fixed] = useState(() => new Map<string, TabularSource>());
  const sourceOf = (): TabularSource => {
    if (sample === "Live") return live;
    const key = `${kind === "Bar" ? BARS : HOURS}/${sample}`;
    const source = fixed.get(key) ?? Readings.sourceOf(sample, kind === "Bar" ? BARS : HOURS);
    fixed.set(key, source);
    return source;
  };
  const series = sample === "Three series" || sample === "Live" ? THREE : sample === "Long names" ? LONG : [API];
  const common = {
    source: sourceOf(),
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
          <LineChart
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
          <AreaChart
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
        <p>Picked: {Readings.describe(picked)}</p>
      </div>
    </Panel>
  );
}
