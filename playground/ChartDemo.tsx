import { useEffect, useState } from "react";
import { LineChart, type ChartSelection, type ChartSeries, type ReferenceLine } from "../src/charts";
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

const HOURS = 72;
const LIVE_EVERY_MS = 250;
const START = Date.UTC(2026, 11, 1);
const COLUMNS: readonly JsonColumn[] = [
  { name: "at", type: "timestamp", isNullable: false },
  { name: "api", type: "float64" },
  { name: "worker", type: "float64" },
  { name: "cron", type: "float64" },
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
    };
  }

  static table(rows: readonly JsonRow[]): JsonTable {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append(rows);
    return table;
  }

  static sourceOf(sample: Exclude<Sample, "Live">): TabularSource {
    if (sample === "Failed") {
      const table = Readings.table(Readings.rows(HOURS / 3));
      table.fail(ApiError.fromClientFailure("network_error", "The connection was lost"));
      return table;
    }
    const rows = sample === "Empty" ? [] : Readings.rows(HOURS);
    const table = Readings.table(sample === "With gaps" ? Readings.withGaps(rows) : rows);
    table.close("complete");
    return table;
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

/** A line chart over every kind of rows it has to cope with. */
export function ChartDemo() {
  const [sample, setSample] = useState<Sample>("One series");
  const [picked, setPicked] = useState<ChartSelection>();
  const live = useLiveReadings(sample === "Live");
  const [fixed] = useState(() => new Map<Sample, TabularSource>());
  const sourceOf = (choice: Sample): TabularSource => {
    if (choice === "Live") return live;
    const source = fixed.get(choice) ?? Readings.sourceOf(choice);
    fixed.set(choice, source);
    return source;
  };
  const series = sample === "Three series" || sample === "Live" ? THREE : sample === "Long names" ? LONG : [API];

  return (
    <Panel title="Charts">
      <div className={styles.stack}>
        <ChoiceGroup
          label="Sample"
          choices={SAMPLES}
          chosen={sample}
          onChoose={(choice) => {
            setSample(choice);
            setPicked(undefined);
          }}
        />
        <LineChart
          key={sample}
          source={sourceOf(sample)}
          label="Load over time"
          x="at"
          series={series}
          onSelect={setPicked}
          {...(picked && { selection: picked })}
          {...(sample === "Reference line" && { references: TARGET })}
          {...(sample === "Live" && { status: { kind: "running" as const } })}
        />
        <p>Picked: {picked ? `${picked.series}, row ${picked.row}` : "nothing"}</p>
      </div>
    </Panel>
  );
}
