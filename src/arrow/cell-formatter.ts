import {
  DateUnit,
  TimeUnit,
  Type,
  type DataType,
  type Date_,
  type Decimal,
  type Timestamp,
  type Vector,
} from "apache-arrow";

export const CELL_KINDS = ["null", "number", "text", "temporal", "nested", "binary", "unknown"] as const;
export type CellKind = (typeof CELL_KINDS)[number];

export interface CellValue {
  /** Display text, possibly shortened. */
  readonly text: string;
  readonly kind: CellKind;
  readonly isTruncated: boolean;
  /** Exact, unshortened value; computed on demand, only when asked. */
  fullText(): string;
}

export interface CellFormatOptions {
  /** Maximum display characters (bytes for binary) before truncation. */
  readonly maxLength?: number;
  /** BCP 47 tag. Without it, every cell shows its exact text. */
  readonly locale?: string;
  /** IANA zone for timestamps that carry a zone in their type; UTC when omitted. Only used with `locale`. */
  readonly timeZone?: string;
}

export const DEFAULT_MAX_CELL_LENGTH = 256;
export const NULL_TEXT = "NULL";

const NULL_CELL: CellValue = { text: NULL_TEXT, kind: "null", isTruncated: false, fullText: () => NULL_TEXT };

const FRACTION_DIGITS = {
  [TimeUnit.SECOND]: 0,
  [TimeUnit.MILLISECOND]: 3,
  [TimeUnit.MICROSECOND]: 6,
  [TimeUnit.NANOSECOND]: 9,
} satisfies Record<TimeUnit, number>;

/** `Intl` rounds past this many fraction digits (its maximum). */
const MAX_FRACTION_DIGITS = 100;
const NUMBER_OPTIONS = { useGrouping: false, maximumFractionDigits: MAX_FRACTION_DIGITS } as const;
const DATE_OPTIONS = { dateStyle: "medium" } as const;
const TIME_OPTIONS = { timeStyle: "medium" } as const;

interface Exact {
  readonly kind: CellKind;
  readonly text: string;
}

interface FormattedCell {
  readonly exact: Exact;
  /** What the cell shows: the exact text, or its localized form when the formatter has a locale. */
  readonly shown: string;
}

/** Timestamp split into whole seconds rounded down and a non-negative fraction of `perSecond` units. */
interface TimestampParts {
  readonly seconds: bigint;
  readonly fraction: bigint;
  readonly digits: number;
  readonly perSecond: bigint;
}

/** The `Intl` formatters of one locale, built once. */
interface LocaleFormats {
  readonly locale: string;
  readonly number: Intl.NumberFormat;
  /** A date has no zone: always UTC. */
  readonly day: Intl.DateTimeFormat;
  /** An instant, in the requested zone. */
  readonly instant: Intl.DateTimeFormat;
  /** A wall-clock reading, shown as stored (UTC). */
  readonly wallClock: Intl.DateTimeFormat;
}

/**
 * Formats Arrow cells without losing precision: 64-bit integers, decimals and timestamps never pass through
 * a JavaScript double. Intended for visible cells only: a cell's display text is built only as far as its
 * limit, so a huge binary or list value costs no more than a short one until its full text is asked for.
 *
 * With `locale`, the text a cell shows follows the language; without it, every cell is exactly as it always was.
 * - An invalid `locale` or `timeZone` throws a `RangeError` on construction that names which one; with both
 *   wrong it names the locale. A `timeZone` is checked even without a `locale`, and then changes nothing.
 * - Only numbers, dates and timestamps change. Text, booleans, binary, lists, structs (and what they hold),
 *   times, durations and intervals are untouched.
 * - No number loses a digit and none is grouped by thousands. A decimal shows the scale of its type (`10,50`).
 *   A number `Intl` could not give without rounding (more than 100 fraction digits) shows its exact text.
 * - A day-unit date never changes day. A timestamp with a zone in its type is an instant, shown in `timeZone`
 *   (UTC by default); one without a zone, and a millisecond-unit date, are wall-clock readings shown as stored.
 *   The result does not depend on the machine's zone.
 * - A date or timestamp the environment cannot represent degrades to `?` and never throws.
 * - `fullText()` is always the exact text, with or without `locale`, whether or not the cell was shortened;
 *   `isTruncated` refers to the text shown.
 * - The `Intl` formatters are built in the constructor, except the decimal ones: one per scale from 1 to 100,
 *   on first use. Formatting a cell builds nothing else.
 */
export class CellFormatter {
  private readonly maxLength: number;
  private readonly formats: LocaleFormats | undefined;
  private readonly decimalFormats = new Map<number, Intl.NumberFormat>();

  /** @throws RangeError when `locale` or `timeZone` is not valid. */
  constructor(options: CellFormatOptions = {}) {
    this.maxLength = options.maxLength ?? DEFAULT_MAX_CELL_LENGTH;
    this.formats = this.buildFormats(options.locale, options.timeZone);
  }

  /** The cell at `index` of `vector`, shortened past `maxLength` (bytes for binary). */
  format(vector: Vector, index: number): CellValue {
    // One character past the longest limit (binary's) is enough to tell whether the value needs shortening.
    const { exact, shown } = this.safeFormatted(vector, index, 2 + this.maxLength * 2 + 1);
    if (exact.kind === "null") return NULL_CELL;

    const limit = exact.kind === "binary" ? 2 + this.maxLength * 2 : this.maxLength;
    if (shown.length <= limit) return { text: shown, kind: exact.kind, isTruncated: false, fullText: () => exact.text };
    return {
      text: `${shown.slice(0, limit)}…`,
      kind: exact.kind,
      isTruncated: true,
      fullText: () => this.safeExactValue(vector, index, Number.POSITIVE_INFINITY).text,
    };
  }

  private safeFormatted(vector: Vector, index: number, budget: number): FormattedCell {
    try {
      const exact = this.exactValue(vector, index, budget);
      return { exact, shown: this.shownText(vector, index, exact) };
    } catch {
      return { exact: { kind: "unknown", text: "?" }, shown: "?" };
    }
  }

  private safeExactValue(vector: Vector, index: number, budget: number): Exact {
    try {
      return this.exactValue(vector, index, budget);
    } catch {
      return { kind: "unknown", text: "?" };
    }
  }

  /** The value's text, built only until it passes `budget` characters (the rest would be cut anyway). */
  private exactValue(vector: Vector, index: number, budget: number): Exact {
    if (!vector.isValid(index)) return { kind: "null", text: NULL_TEXT };
    const type = vector.type as DataType;

    switch (type.typeId) {
      case Type.Int:
      case Type.Float:
        return { kind: "number", text: String(vector.get(index)) };
      case Type.Decimal:
        return { kind: "number", text: this.decimalText(vector.get(index) as ArrayLike<number>, type as Decimal) };
      case Type.Utf8:
      case Type.LargeUtf8:
      case Type.Bool:
        return { kind: "text", text: String(vector.get(index)) };
      case Type.Timestamp:
        return this.exactTimestamp(vector, index, type as Timestamp);
      case Type.Date:
        return this.exactDate(vector, index, type as Date_);
      case Type.Time:
      case Type.Duration:
      case Type.Interval:
        return { kind: "temporal", text: String(vector.get(index)) };
      case Type.Binary:
      case Type.LargeBinary:
      case Type.FixedSizeBinary:
        return { kind: "binary", text: this.hexOf(vector.get(index) as Uint8Array, budget) };
      case Type.Dictionary:
        return this.exactDictionary(vector.get(index));
      case Type.List:
      case Type.FixedSizeList:
        return this.exactList(vector.get(index) as Vector, budget);
      case Type.Struct:
        return this.exactStruct(vector, index, type, budget);
      default:
        return { kind: "unknown", text: String(vector.get(index)) };
    }
  }

  private exactTimestamp(vector: Vector, index: number, type: Timestamp): Exact {
    const raw = this.rawValue(vector, index);
    if (typeof raw !== "bigint") return { kind: "unknown", text: String(vector.get(index)) };
    return { kind: "temporal", text: this.timestampText(raw, type) };
  }

  private exactDate(vector: Vector, index: number, type: Date_): Exact {
    const iso = new Date(Number(vector.get(index))).toISOString();
    return { kind: "temporal", text: type.unit === DateUnit.DAY ? iso.slice(0, 10) : iso };
  }

  private exactDictionary(value: unknown): Exact {
    if (typeof value === "string" || typeof value === "boolean") return { kind: "text", text: String(value) };
    if (typeof value === "number" || typeof value === "bigint") return { kind: "number", text: String(value) };
    return { kind: "unknown", text: String(value) };
  }

  private exactList(items: Vector, budget: number): Exact {
    const parts = new BoundedParts(budget);
    for (let item = 0; item < items.length && !parts.isFull; item++) parts.add(this.nestedJson(items, item, budget));
    return { kind: "nested", text: `[${parts.joined()}]` };
  }

  private exactStruct(vector: Vector, index: number, type: DataType, budget: number): Exact {
    const parts = new BoundedParts(budget);
    for (let child = 0; child < type.children.length && !parts.isFull; child++) {
      const column = vector.getChildAt(child);
      const name = JSON.stringify(type.children[child]?.name ?? "");
      parts.add(`${name}:${column ? this.nestedJson(column, index, budget) : "null"}`);
    }
    return { kind: "nested", text: `{${parts.joined()}}` };
  }

  private nestedJson(vector: Vector, index: number, budget: number): string {
    const exact = this.exactValue(vector, index, budget);
    if (exact.kind === "null") return "null";
    if (exact.kind === "nested") return exact.text;
    const value: unknown = vector.get(index);
    if (exact.kind === "number" && typeof value === "number" && Number.isFinite(value)) return exact.text;
    if (exact.kind === "text" && typeof value === "boolean") return exact.text;
    return JSON.stringify(exact.text);
  }

  /** `0x` and two hex digits per byte, stopping once the text passes `budget` characters. */
  private hexOf(bytes: Uint8Array, budget: number): string {
    let hex = "0x";
    for (let index = 0; index < bytes.length && hex.length <= budget; index++) {
      hex += (bytes[index] ?? 0).toString(16).padStart(2, "0");
    }
    return hex;
  }

  private decimalText(words: ArrayLike<number>, type: Decimal): string {
    let unsigned = 0n;
    for (let index = words.length - 1; index >= 0; index--) unsigned = (unsigned << 32n) | BigInt(words[index] ?? 0);
    const value = BigInt.asIntN(type.bitWidth, unsigned);
    const digits = (value < 0n ? -value : value).toString();
    const sign = value < 0n ? "-" : "";
    if (type.scale <= 0) return `${sign}${digits}${"0".repeat(-type.scale)}`;
    const padded = digits.padStart(type.scale + 1, "0");
    return `${sign}${padded.slice(0, -type.scale)}.${padded.slice(-type.scale)}`;
  }

  /** Raw stored integer at `index`; `Vector.get` would round sub-millisecond timestamps to a double. */
  private rawValue(vector: Vector, index: number): bigint | number | undefined {
    let local = index;
    for (const chunk of vector.data) {
      if (local < chunk.length) return (chunk.values as ArrayLike<bigint | number>)[local];
      local -= chunk.length;
    }
    return undefined;
  }

  private timestampText(raw: bigint, type: Timestamp): string {
    const { seconds, fraction, digits } = this.splitTimestamp(raw, type);
    const base = new Date(Number(seconds) * 1000).toISOString().slice(0, 19);
    const decimals = digits === 0 ? "" : `.${fraction.toString().padStart(digits, "0")}`;
    // Stored instants are UTC; a zone-less type is a wall-clock value and gets no suffix.
    return `${base}${decimals}${type.timezone ? "Z" : ""}`;
  }

  private splitTimestamp(raw: bigint, type: Timestamp): TimestampParts {
    const digits = FRACTION_DIGITS[type.unit];
    const perSecond = 10n ** BigInt(digits);
    let seconds = raw / perSecond;
    let fraction = raw % perSecond;
    if (fraction < 0n) {
      fraction += perSecond;
      seconds -= 1n;
    }
    return { seconds, fraction, digits, perSecond };
  }

  private timestampMilliseconds(raw: bigint, type: Timestamp): number {
    const { seconds, fraction, perSecond } = this.splitTimestamp(raw, type);
    return Number(seconds) * 1000 + Number((fraction * 1000n) / perSecond);
  }

  private shownText(vector: Vector, index: number, exact: Exact): string {
    const formats = this.formats;
    if (!formats) return exact.text;
    const type = vector.type as DataType;

    if (exact.kind === "number") {
      if (type.typeId === Type.Decimal) return this.shownDecimal(formats, exact.text, (type as Decimal).scale);
      return this.shownNumber(formats.number, exact.text);
    }
    if (exact.kind !== "temporal") return exact.text;
    if (type.typeId === Type.Timestamp) {
      const raw = this.rawValue(vector, index) as bigint;
      const format = (type as Timestamp).timezone ? formats.instant : formats.wallClock;
      return format.format(this.timestampMilliseconds(raw, type as Timestamp));
    }
    if (type.typeId === Type.Date) {
      const isDay = (type as Date_).unit === DateUnit.DAY;
      return (isDay ? formats.day : formats.wallClock).format(Number(vector.get(index)));
    }
    return exact.text;
  }

  private shownDecimal(formats: LocaleFormats, exactText: string, scale: number): string {
    if (scale <= 0) return this.shownNumber(formats.number, exactText);
    if (scale > MAX_FRACTION_DIGITS) return exactText;
    let format = this.decimalFormats.get(scale);
    if (!format) {
      format = new Intl.NumberFormat(formats.locale, { ...NUMBER_OPTIONS, minimumFractionDigits: scale });
      this.decimalFormats.set(scale, format);
    }
    return this.shownNumber(format, exactText);
  }

  /** `Intl` reads the string exactly (MDN), so no digit passes through a double. */
  private shownNumber(format: Intl.NumberFormat, exactText: string): string {
    if (this.hasTooManyFractionDigits(exactText)) return exactText;
    return format.format(exactText as unknown as number);
  }

  private hasTooManyFractionDigits(exactText: string): boolean {
    const match = /^-?\d+(?:\.(\d+))?e-(\d+)$/.exec(exactText);
    if (!match) return false;
    return (match[1]?.length ?? 0) + Number(match[2]) > MAX_FRACTION_DIGITS;
  }

  private buildFormats(locale: string | undefined, timeZone: string | undefined): LocaleFormats | undefined {
    if (locale === undefined) {
      if (timeZone !== undefined)
        this.buildOrThrow("time zone", timeZone, () => new Intl.DateTimeFormat(undefined, { timeZone }));
      return undefined;
    }
    const zone = timeZone ?? "UTC";
    const dateTime = { ...DATE_OPTIONS, ...TIME_OPTIONS };
    const day = this.buildOrThrow(
      "locale",
      locale,
      () => new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS, timeZone: "UTC" }),
    );
    const instant = this.buildOrThrow(
      "time zone",
      zone,
      () => new Intl.DateTimeFormat(locale, { ...dateTime, timeZone: zone }),
    );
    const wallClock = zone === "UTC" ? instant : new Intl.DateTimeFormat(locale, { ...dateTime, timeZone: "UTC" });
    return { locale, number: new Intl.NumberFormat(locale, NUMBER_OPTIONS), day, instant, wallClock };
  }

  private buildOrThrow<T>(what: "locale" | "time zone", value: string, build: () => T): T {
    try {
      return build();
    } catch (error) {
      throw new RangeError(`Invalid ${what}: ${JSON.stringify(value)}`, { cause: error });
    }
  }
}

/** Comma-joined parts that stop growing once their text passes a character budget. */
class BoundedParts {
  private readonly parts: string[] = [];
  private length = 0;

  constructor(private readonly budget: number) {}

  get isFull(): boolean {
    return this.length > this.budget;
  }

  add(part: string): void {
    this.length += part.length + (this.parts.length > 0 ? 1 : 0);
    this.parts.push(part);
  }

  joined(): string {
    return this.parts.join(",");
  }
}
