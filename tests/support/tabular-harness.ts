import {
  Bool,
  DateDay,
  Decimal,
  Field,
  Float64,
  Int64,
  List,
  Schema,
  Table,
  TimestampMillisecond,
  Utf8,
  vectorFromArray,
  type DataType,
  type Vector,
} from "apache-arrow";
import { CellFormatter, ResultBuffer } from "../../src/arrow";
import type { TabularCloseReason } from "../../src/data";
import { JsonTable, type JsonColumn, type JsonColumnType, type JsonRow } from "../../src/data";
import type { TabularSourceHarness } from "../../src/testing/vitest";
import { decimalWords } from "./test-vectors";

const DECIMAL_SCALE = 2;

/** The Arrow type that carries what each JSON column type does. */
const ARROW_TYPES: Record<JsonColumnType, DataType> = {
  int64: new Int64(),
  float64: new Float64(),
  decimal: new Decimal(DECIMAL_SCALE, 38, 128),
  utf8: new Utf8(),
  bool: new Bool(),
  timestamp: new TimestampMillisecond("UTC"),
  date: new DateDay(),
  json: new List(new Field("item", new Utf8())),
};

/** Feeds JSON rows to a `ResultBuffer` as the Arrow batches a server would have sent for them. */
export class ArrowHarness implements TabularSourceHarness {
  readonly source: ResultBuffer;
  private readonly schema: Schema;

  constructor(
    private readonly columns: readonly JsonColumn[],
    formatter = new CellFormatter(),
  ) {
    this.source = new ResultBuffer({ formatter });
    this.schema = new Schema(columns.map(({ name, type, isNullable = true }) => this.field(name, type, isNullable)));
  }

  open(): void {
    this.source.open(this.schema);
  }

  append(rows: readonly JsonRow[]): void {
    const vectors = Object.fromEntries(this.columns.map((column) => [column.name, this.vectorOf(column, rows)]));
    for (const batch of new Table(this.schema, vectors).batches) this.source.push(batch);
  }

  close(reason: TabularCloseReason): void {
    this.source.close(reason);
  }

  private field(name: string, type: JsonColumnType, isNullable: boolean): Field {
    return new Field(name, ARROW_TYPES[type], isNullable);
  }

  private vectorOf({ name, type }: JsonColumn, rows: readonly JsonRow[]): Vector {
    return vectorFromArray(
      rows.map((row) => this.arrowValue(type, row[name] ?? null)),
      ARROW_TYPES[type],
    );
  }

  private arrowValue(type: JsonColumnType, value: unknown): unknown {
    if (value === null) return null;
    switch (type) {
      case "int64":
        return BigInt(value as string);
      case "float64":
        return Number(value);
      case "decimal":
        return decimalWords(BigInt((value as string).replace(".", "")));
      case "timestamp":
      case "date":
        return Date.parse(value as string);
      default:
        return value;
    }
  }
}

/** Feeds JSON rows to a `JsonTable`, as they come. */
export class JsonHarness implements TabularSourceHarness {
  readonly source: JsonTable;

  constructor(columns: readonly JsonColumn[], format: { locale?: string; timeZone?: string } = {}) {
    this.source = new JsonTable({ columns, ...format });
  }

  open(): void {
    this.source.open();
  }

  append(rows: readonly JsonRow[]): void {
    this.source.append(rows);
  }

  close(reason: TabularCloseReason): void {
    this.source.close(reason);
  }
}
