import { useMemo, useState } from "react";
import { Bool, Float64, Int64, Schema, Field, Table, TimestampMillisecond, Utf8, vectorFromArray } from "apache-arrow";
import { ResultBuffer } from "../src/arrow";
import { ApiError } from "../src/core";
import { JsonTable, type JsonColumn, type JsonRow, type TabularSource } from "../src/data";
import { ResultsGrid } from "../src/grid";
import { Panel } from "../src/ui";
import { ChoiceGroup } from "./ChoiceGroup";
import styles from "./playground.module.css";

const FORMATS = ["None", "JSON", "Arrow", "JSON with a bad row"] as const;
type Format = (typeof FORMATS)[number];

const COLUMNS: readonly JsonColumn[] = [
  { name: "order_id", type: "int64", isNullable: false },
  { name: "customer", type: "utf8" },
  { name: "amount", type: "float64" },
  { name: "is_paid", type: "bool" },
  { name: "created_at", type: "timestamp" },
];
const ROWS: readonly JsonRow[] = [
  {
    order_id: "9007199254740993",
    customer: "Ana",
    amount: 120.5,
    is_paid: true,
    created_at: "2026-07-01T10:00:00.000Z",
  },
  { order_id: "9007199254740994", customer: null, amount: 80, is_paid: false, created_at: "2026-07-01T11:30:00.000Z" },
  { order_id: "9007199254740995", customer: "Luis", amount: null, is_paid: null, created_at: null },
];
const BAD_ROW: JsonRow = { order_id: "not a number", customer: "Eva" };

/** The same few rows, loaded from each format. */
class SampleRows {
  static load(format: Exclude<Format, "None">): TabularSource {
    return format === "Arrow" ? SampleRows.fromArrow() : SampleRows.fromJson(format === "JSON" ? [] : [BAD_ROW]);
  }

  private static fromJson(extraRows: readonly JsonRow[]): JsonTable {
    const table = new JsonTable({ columns: COLUMNS });
    table.open();
    table.append(ROWS);
    try {
      table.append(extraRows);
    } catch (error) {
      // The table has already ended as failed, and the grid says so.
      if (!(error instanceof ApiError)) throw error;
    }
    table.close("complete");
    return table;
  }

  private static fromArrow(): ResultBuffer {
    const valuesOf = (name: string) => ROWS.map((row) => row[name] ?? null);
    const schema = new Schema([
      new Field("order_id", new Int64(), false),
      new Field("customer", new Utf8(), true),
      new Field("amount", new Float64(), true),
      new Field("is_paid", new Bool(), true),
      new Field("created_at", new TimestampMillisecond("UTC"), true),
    ]);
    const table = new Table(schema, {
      order_id: vectorFromArray(
        valuesOf("order_id").map((id) => BigInt(id as string)),
        new Int64(),
      ),
      customer: vectorFromArray(valuesOf("customer"), new Utf8()),
      amount: vectorFromArray(valuesOf("amount"), new Float64()),
      is_paid: vectorFromArray(valuesOf("is_paid"), new Bool()),
      created_at: vectorFromArray(
        valuesOf("created_at").map((at) => (at === null ? null : Date.parse(at as string))),
        new TimestampMillisecond("UTC"),
      ),
    });
    const buffer = new ResultBuffer();
    buffer.open(table.schema);
    for (const batch of table.batches) buffer.push(batch);
    buffer.close("complete");
    return buffer;
  }
}

/** One screen over two formats: only the line that creates the source knows which. */
export function SourceDemo() {
  const [format, setFormat] = useState<Format>("None");
  const source = useMemo(() => (format === "None" ? null : SampleRows.load(format)), [format]);

  return (
    <Panel title="Same rows, two formats">
      <div className={styles.stack}>
        <ChoiceGroup label="Format" choices={FORMATS} chosen={format} onChoose={(choice) => setFormat(choice)} />
        {source ? (
          <div className={styles.smallGridHost}>
            <ResultsGrid buffer={source} status={{ kind: "complete" }} labels={{ gridName: "Sample rows" }} />
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
