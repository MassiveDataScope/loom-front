import type { CellKind } from "./cell-value.js";
import type { LocaleFormats } from "./locale-formats.js";

/**
 * What a JSON column may hold.
 * - `int64`: a number up to 2^53 - 1, or a text for any 64-bit integer.
 * - `float64`: a number, or `"NaN"`, `"Infinity"` or `"-Infinity"`.
 * - `decimal`: a text, such as `"10.50"`: a JSON number would already have lost digits.
 * - `timestamp`: ISO 8601 with its zone, up to nanoseconds. `date`: `YYYY-MM-DD`.
 * - `json`: any JSON value, shown as its text.
 */
export const JSON_COLUMN_TYPES = ["int64", "float64", "decimal", "utf8", "bool", "timestamp", "date", "json"] as const;
export type JsonColumnType = (typeof JSON_COLUMN_TYPES)[number];

export interface JsonColumn {
  /** The key of its value in each row. */
  readonly name: string;
  /** What screens show instead of the name. Files and keys keep the name. */
  readonly label?: string | undefined;
  readonly type: JsonColumnType;
  /** Whether a row may hold a null or leave the key out; true by default. */
  readonly isNullable?: boolean;
}

/** A value already checked: its exact text and where it falls on an axis. */
export interface JsonCell {
  readonly text: string;
  readonly number: number | null;
}

const KINDS: Record<JsonColumnType, CellKind> = {
  int64: "number",
  float64: "number",
  decimal: "number",
  utf8: "text",
  bool: "text",
  timestamp: "temporal",
  date: "temporal",
  json: "nested",
};
const EXPECTED: Record<JsonColumnType, string> = {
  int64: "must be a 64-bit integer, as a text past 2^53 - 1",
  float64: 'must be a number, "NaN", "Infinity" or "-Infinity"',
  decimal: 'must be a decimal as a text, such as "10.50"',
  utf8: "must be a text",
  bool: "must be true or false",
  timestamp: "must be an ISO 8601 date and time with its zone",
  date: "must be a date as YYYY-MM-DD",
  json: "must be a JSON value",
};

const INTEGER = /^-?(?:0|[1-9]\d{0,18})$/;
const DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.(\d+))?$/;
const NON_FINITE_TEXTS: ReadonlySet<unknown> = new Set(["NaN", "Infinity", "-Infinity"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(?:Z|([+-])(\d{2}):(\d{2}))$/;
const SECONDS_LENGTH = "YYYY-MM-DDTHH:mm:ss".length;
/** The length of `toISOString` for the years 0 to 9999; it is longer outside them. */
const ISO_LENGTH = "YYYY-MM-DDTHH:mm:ss.sssZ".length;
const MINUTE_MS = 60_000;

/** Reads and shows the values of one JSON column. */
export class JsonColumnReader {
  readonly name: string;
  readonly kind: CellKind;
  readonly isNullable: boolean;
  /** What a value of this column has to be, for whoever sent one that is not. */
  readonly expected: string;
  private readonly type: JsonColumnType;

  constructor({ name, type, isNullable = true }: JsonColumn) {
    this.name = name;
    this.type = type;
    this.isNullable = isNullable;
    this.kind = KINDS[type];
    this.expected = EXPECTED[type];
  }

  /** The checked value, or `undefined` when it does not fit the column. Nulls are the caller's business. */
  read(value: unknown): JsonCell | undefined {
    switch (this.type) {
      case "int64":
        return this.readInteger(value);
      case "float64":
        return typeof value === "number" || NON_FINITE_TEXTS.has(value) ? this.numeric(String(value)) : undefined;
      case "decimal":
        return typeof value === "string" && DECIMAL.test(value) ? this.numeric(value) : undefined;
      case "utf8":
        return typeof value === "string" ? { text: value, number: null } : undefined;
      case "bool":
        return typeof value === "boolean" ? { text: String(value), number: null } : undefined;
      case "timestamp":
        return typeof value === "string" ? this.readTimestamp(value) : undefined;
      case "date":
        return typeof value === "string" ? this.readDate(value) : undefined;
      case "json":
        return this.readJson(value);
    }
  }

  /** The text a cell shows: the exact one, or as `formats` writes it. */
  shownText(cell: JsonCell, formats: LocaleFormats | undefined): string {
    if (!formats) return cell.text;
    if (this.type === "int64" || this.type === "float64") return formats.number(cell.text);
    if (this.type === "decimal") return formats.decimal(cell.text, DECIMAL.exec(cell.text)?.[1]?.length ?? 0);
    if (cell.number === null) return cell.text;
    return this.type === "date" ? formats.day(cell.number) : formats.instant(cell.number);
  }

  private numeric(text: string): JsonCell {
    const number = Number(text);
    return { text, number: Number.isFinite(number) ? number : null };
  }

  private readInteger(value: unknown): JsonCell | undefined {
    if (typeof value === "number") return Number.isSafeInteger(value) ? this.numeric(String(value)) : undefined;
    if (typeof value !== "string" || !INTEGER.test(value)) return undefined;
    const integer = BigInt(value);
    return BigInt.asIntN(64, integer) === integer ? this.numeric(integer.toString()) : undefined;
  }

  private readDate(value: string): JsonCell | undefined {
    if (!DATE.test(value)) return undefined;
    const midnight = this.utcMilliseconds(`${value}T00:00:00`);
    return midnight === undefined ? undefined : { text: value, number: midnight };
  }

  /** Written in UTC with the fraction digits it came with, as an Arrow timestamp is. */
  private readTimestamp(value: string): JsonCell | undefined {
    const match = TIMESTAMP.exec(value);
    if (!match) return undefined;
    const [, wallClock = "", fraction = "", sign, hours = "0", minutes = "0"] = match;
    const wallClockMs = this.utcMilliseconds(wallClock);
    if (wallClockMs === undefined || Number(hours) > 23 || Number(minutes) > 59) return undefined;
    const offsetMs = (Number(hours) * 60 + Number(minutes)) * MINUTE_MS;
    const instantMs = sign === "-" ? wallClockMs + offsetMs : wallClockMs - offsetMs;
    const iso = new Date(instantMs).toISOString();
    if (iso.length !== ISO_LENGTH) return undefined;
    return {
      text: `${iso.slice(0, SECONDS_LENGTH)}${fraction && `.${fraction}`}Z`,
      number: instantMs + Number(fraction.slice(0, 3).padEnd(3, "0")),
    };
  }

  private readJson(value: unknown): JsonCell | undefined {
    try {
      const text = JSON.stringify(value) as string | undefined;
      return text === undefined ? undefined : { text, number: null };
    } catch {
      return undefined;
    }
  }

  /** `Date.parse` rolls 30 February over to March; a date that does not read back the same does not exist. */
  private utcMilliseconds(wallClock: string): number | undefined {
    const milliseconds = Date.parse(`${wallClock}Z`);
    if (Number.isNaN(milliseconds)) return undefined;
    return new Date(milliseconds).toISOString().startsWith(wallClock) ? milliseconds : undefined;
  }
}
