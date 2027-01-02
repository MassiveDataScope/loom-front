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
export type JsonColumnType = "int64" | "float64" | "decimal" | "utf8" | "bool" | "timestamp" | "date" | "json";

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

/** What a column of one type is, how it reads a value and how it writes it in a language. */
interface JsonType {
  readonly kind: CellKind;
  readonly expected: string;
  /** The checked value, or `undefined` when it is not of this type. */
  read(value: unknown): JsonCell | undefined;
  /** Left out by a type that reads the same in every language. */
  localized?(cell: JsonCell, formats: LocaleFormats): string;
}

const INTEGER = /^-?(?:0|[1-9]\d{0,18})$/;
const DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.(\d+))?$/;
const NON_FINITE_TEXTS: ReadonlySet<unknown> = new Set(["NaN", "Infinity", "-Infinity"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIMESTAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;
const SECONDS_LENGTH = "YYYY-MM-DDTHH:mm:ss".length;
/** The length of `toISOString` for the years 0 to 9999; it is longer outside them. */
const ISO_LENGTH = "YYYY-MM-DDTHH:mm:ss.sssZ".length;

function numeric(text: string): JsonCell {
  const number = Number(text);
  return { text, number: Number.isFinite(number) ? number : null };
}

function readInteger(value: unknown): JsonCell | undefined {
  if (typeof value === "number") return Number.isSafeInteger(value) ? numeric(String(value)) : undefined;
  if (typeof value !== "string" || !INTEGER.test(value)) return undefined;
  const integer = BigInt(value);
  return BigInt.asIntN(64, integer) === integer ? numeric(integer.toString()) : undefined;
}

/** `Date.parse` rolls 30 February over to March; a date that does not read back the same does not exist. */
function utcMilliseconds(wallClock: string): number | undefined {
  const milliseconds = Date.parse(`${wallClock}Z`);
  if (Number.isNaN(milliseconds)) return undefined;
  return new Date(milliseconds).toISOString().startsWith(wallClock) ? milliseconds : undefined;
}

function readDate(value: unknown): JsonCell | undefined {
  if (typeof value !== "string" || !DATE.test(value)) return undefined;
  const midnight = utcMilliseconds(`${value}T00:00:00`);
  return midnight === undefined ? undefined : { text: value, number: midnight };
}

/** Written in UTC with the fraction digits it came with, as an Arrow timestamp is. */
function readTimestamp(value: unknown): JsonCell | undefined {
  const match = typeof value === "string" && TIMESTAMP.exec(value);
  if (!match) return undefined;
  const [, wallClock = "", fraction = "", zone = ""] = match;
  if (utcMilliseconds(wallClock) === undefined) return undefined;
  const instant = new Date(`${wallClock}${zone}`);
  const iso = instant.toISOString();
  if (iso.length !== ISO_LENGTH) return undefined;
  return {
    text: `${iso.slice(0, SECONDS_LENGTH)}${fraction && `.${fraction}`}Z`,
    number: instant.getTime() + Number(fraction.slice(0, 3).padEnd(3, "0")),
  };
}

function readJson(value: unknown): JsonCell | undefined {
  try {
    const text = JSON.stringify(value) as string | undefined;
    return text === undefined ? undefined : { text, number: null };
  } catch {
    return undefined;
  }
}

const TYPES: Readonly<Record<JsonColumnType, JsonType>> = {
  int64: {
    kind: "number",
    expected: "must be a 64-bit integer, as a text past 2^53 - 1",
    read: readInteger,
    localized: ({ text }, formats) => formats.number(text),
  },
  float64: {
    kind: "number",
    expected: 'must be a number, "NaN", "Infinity" or "-Infinity"',
    read: (value) => (typeof value === "number" || NON_FINITE_TEXTS.has(value) ? numeric(String(value)) : undefined),
    localized: ({ text }, formats) => formats.number(text),
  },
  decimal: {
    kind: "number",
    expected: 'must be a decimal as a text, such as "10.50"',
    read: (value) => (typeof value === "string" && DECIMAL.test(value) ? numeric(value) : undefined),
    localized: ({ text }, formats) => formats.decimal(text, DECIMAL.exec(text)?.[1]?.length ?? 0),
  },
  utf8: {
    kind: "text",
    expected: "must be a text",
    read: (value) => (typeof value === "string" ? { text: value, number: null } : undefined),
  },
  bool: {
    kind: "text",
    expected: "must be true or false",
    read: (value) => (typeof value === "boolean" ? { text: String(value), number: null } : undefined),
  },
  timestamp: {
    kind: "temporal",
    expected: "must be an ISO 8601 date and time with its zone",
    read: readTimestamp,
    localized: ({ text, number }, formats) => (number === null ? text : formats.instant(number)),
  },
  date: {
    kind: "temporal",
    expected: "must be a date as YYYY-MM-DD",
    read: readDate,
    localized: ({ text, number }, formats) => (number === null ? text : formats.day(number)),
  },
  json: { kind: "nested", expected: "must be a JSON value", read: readJson },
};

/** Reads and shows the values of one JSON column. */
export class JsonColumnReader {
  readonly name: string;
  readonly isNullable: boolean;
  private readonly type: JsonType;

  constructor({ name, type, isNullable = true }: JsonColumn) {
    this.name = name;
    this.isNullable = isNullable;
    this.type = TYPES[type];
  }

  get kind(): CellKind {
    return this.type.kind;
  }

  /** What a value of this column has to be, for whoever sent one that is not. */
  get expected(): string {
    return this.type.expected;
  }

  /** The checked value, or `undefined` when it does not fit the column. Nulls are the caller's business. */
  read(value: unknown): JsonCell | undefined {
    return this.type.read(value);
  }

  /** The text a cell shows: the exact one, or as `formats` writes it. */
  shownText(cell: JsonCell, formats: LocaleFormats | undefined): string {
    return (formats && this.type.localized?.(cell, formats)) ?? cell.text;
  }
}
