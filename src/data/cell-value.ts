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

export const DEFAULT_MAX_CELL_LENGTH = 256;
export const NULL_TEXT = "NULL";

export const NULL_CELL: CellValue = { text: NULL_TEXT, kind: "null", isTruncated: false, fullText: () => NULL_TEXT };

/** The text a cell shows: whole up to `limit` characters, cut and marked with an ellipsis past it. */
export function shortenedText(text: string, limit: number): Pick<CellValue, "text" | "isTruncated"> {
  if (text.length <= limit) return { text, isTruncated: false };
  return { text: `${text.slice(0, limit)}…`, isTruncated: true };
}
