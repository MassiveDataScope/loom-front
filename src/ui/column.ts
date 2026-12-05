/** The six colour families a column type can belong to. Colour means data type and nothing else. */
export const TYPE_FAMILIES = ["integer", "decimal", "text", "temporal", "boolean", "nested"] as const;
export type TypeFamily = (typeof TYPE_FAMILIES)[number];

const PREFIXES: readonly (readonly [string, TypeFamily])[] = [
  ["interval", "temporal"], // before "int", which it also starts with
  ["int", "integer"],
  ["uint", "integer"],
  ["float", "decimal"],
  ["double", "decimal"],
  ["halffloat", "decimal"],
  ["decimal", "decimal"],
  ["string", "text"],
  ["large_string", "text"],
  ["utf8", "text"],
  ["largeutf8", "text"],
  ["timestamp", "temporal"],
  ["date", "temporal"],
  ["time", "temporal"],
  ["duration", "temporal"],
  ["bool", "boolean"],
];

const MAGNITUDES: ReadonlySet<TypeFamily> = new Set(["integer", "decimal"]);
const IDENTIFIER_NAME = /(^id|_id|_key|_code)$/i;

/**
 * A column type as a server spells it, by pyarrow (`int64`, `timestamp[us]`) or by Arrow JS (`Int64`,
 * `Timestamp<MICROSECOND>`), and the family it belongs to.
 */
export class ColumnType {
  private constructor(
    /** The spelling it was parsed from. */
    readonly text: string,
    readonly family: TypeFamily,
  ) {}

  /** Anything unrecognised is `nested`: a neutral badge is better than a wrong scalar one. */
  static parse(text: string): ColumnType {
    return new ColumnType(text, ColumnType.familyOf(text.trim().toLowerCase()));
  }

  isSameFamily(other: ColumnType): boolean {
    return this.family === other.family;
  }

  private static familyOf(name: string): TypeFamily {
    if (name.startsWith("dictionary")) return ColumnType.familyOf(ColumnType.dictionaryValues(name));
    return PREFIXES.find(([prefix]) => name.startsWith(prefix))?.[1] ?? "nested";
  }

  /** What a dictionary encodes: `Dictionary<Int32, Utf8>` (Arrow JS) or `dictionary<values=string, …>` (pyarrow). */
  private static dictionaryValues(name: string): string {
    const named = /values=([^,>]+)/.exec(name);
    if (named?.[1]) return named[1];
    return name.slice(name.lastIndexOf(",") + 1, name.lastIndexOf(">")).trim();
  }
}

export const COLUMN_ALIGNMENTS = ["start", "end"] as const;
export type ColumnAlignment = (typeof COLUMN_ALIGNMENTS)[number];

/** A named column of a result, and how it reads. Both answers are fixed at construction: a grid reads them per cell. */
export class Column {
  /** Whether the name reads as an identifier (`id`, `customer_id`, `sku_code`) rather than a measure. */
  readonly isIdentifier: boolean;
  /** Magnitudes read best right-aligned; identifiers are numbers nobody compares by size. */
  readonly alignment: ColumnAlignment;

  constructor(
    readonly name: string,
    readonly type: ColumnType,
  ) {
    this.isIdentifier = IDENTIFIER_NAME.test(name);
    this.alignment = MAGNITUDES.has(type.family) && !this.isIdentifier ? "end" : "start";
  }
}
