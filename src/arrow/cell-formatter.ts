import { DateUnit, TimeUnit, Type, type DataType, type Decimal, type Timestamp, type Vector } from "apache-arrow";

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

interface Exact {
  readonly kind: CellKind;
  readonly text: string;
}

/**
 * Formats Arrow cells without losing precision: 64-bit integers, decimals and timestamps never pass through
 * a JavaScript double. Intended for visible cells only: a cell's display text is built only as far as its
 * limit, so a huge binary or list value costs no more than a short one until its full text is asked for.
 */
export class CellFormatter {
  private readonly maxLength: number;

  constructor(options: CellFormatOptions = {}) {
    this.maxLength = options.maxLength ?? DEFAULT_MAX_CELL_LENGTH;
  }

  /** The cell at `index` of `vector`, shortened past `maxLength` (bytes for binary). */
  format(vector: Vector, index: number): CellValue {
    // One character past the longest limit (binary's) is enough to tell whether the value needs shortening.
    const exact = this.safeExactValue(vector, index, 2 + this.maxLength * 2 + 1);
    if (exact.kind === "null") return NULL_CELL;

    const limit = exact.kind === "binary" ? 2 + this.maxLength * 2 : this.maxLength;
    const shown = exact.text;
    if (shown.length <= limit) return { text: shown, kind: exact.kind, isTruncated: false, fullText: () => shown };
    return {
      text: `${shown.slice(0, limit)}…`,
      kind: exact.kind,
      isTruncated: true,
      fullText: () => this.safeExactValue(vector, index, Number.POSITIVE_INFINITY).text,
    };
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
      case Type.Timestamp: {
        const raw = this.rawValue(vector, index);
        if (typeof raw !== "bigint") return { kind: "unknown", text: String(vector.get(index)) };
        return { kind: "temporal", text: this.timestampText(raw, type as Timestamp) };
      }
      case Type.Date: {
        const iso = new Date(Number(vector.get(index))).toISOString();
        const unit = (type as DataType & { unit: DateUnit }).unit;
        return { kind: "temporal", text: unit === DateUnit.DAY ? iso.slice(0, 10) : iso };
      }
      case Type.Time:
      case Type.Duration:
      case Type.Interval:
        return { kind: "temporal", text: String(vector.get(index)) };
      case Type.Binary:
      case Type.LargeBinary:
      case Type.FixedSizeBinary:
        return { kind: "binary", text: this.hexOf(vector.get(index) as Uint8Array, budget) };
      case Type.Dictionary: {
        const value: unknown = vector.get(index);
        if (typeof value === "string" || typeof value === "boolean") return { kind: "text", text: String(value) };
        if (typeof value === "number" || typeof value === "bigint") return { kind: "number", text: String(value) };
        return { kind: "unknown", text: String(value) };
      }
      case Type.List:
      case Type.FixedSizeList: {
        const items = vector.get(index) as Vector;
        const parts = new BoundedParts(budget);
        for (let item = 0; item < items.length && !parts.isFull; item++) parts.add(this.nestedJson(items, item, budget));
        return { kind: "nested", text: `[${parts.joined()}]` };
      }
      case Type.Struct: {
        const parts = new BoundedParts(budget);
        for (let child = 0; child < type.children.length && !parts.isFull; child++) {
          const column = vector.getChildAt(child);
          const name = JSON.stringify(type.children[child]?.name ?? "");
          parts.add(`${name}:${column ? this.nestedJson(column, index, budget) : "null"}`);
        }
        return { kind: "nested", text: `{${parts.joined()}}` };
      }
      default:
        return { kind: "unknown", text: String(vector.get(index)) };
    }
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
    const digits = FRACTION_DIGITS[type.unit];
    const perSecond = 10n ** BigInt(digits);
    let seconds = raw / perSecond;
    let fraction = raw % perSecond;
    if (fraction < 0n) {
      fraction += perSecond;
      seconds -= 1n;
    }
    const base = new Date(Number(seconds) * 1000).toISOString().slice(0, 19);
    const decimals = digits === 0 ? "" : `.${fraction.toString().padStart(digits, "0")}`;
    // Stored instants are UTC; a zone-less type is a wall-clock value and gets no suffix.
    return `${base}${decimals}${type.timezone ? "Z" : ""}`;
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
