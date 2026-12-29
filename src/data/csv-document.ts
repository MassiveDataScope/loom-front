import type { CellValue } from "./cell-value.js";
import type { TabularSource } from "./tabular-source.js";

export const CSV_SEPARATORS = [",", ";", "\t"] as const;
export type CsvSeparator = (typeof CSV_SEPARATORS)[number];

export interface CsvOptions {
  /** A comma by default. */
  readonly separator?: CsvSeparator;
  /** Whether the file starts with a byte order mark, which Excel needs to read UTF-8; true by default. */
  readonly hasByteOrderMark?: boolean;
}

const BYTE_ORDER_MARK = "\uFEFF";
const LINE_END = "\r\n";
/** The first characters a spreadsheet reads as the start of a formula; some also read the full-width signs. */
const FORMULA_START = /^[=+\-@\t\r\n＝＋－＠]/;

/** How one separator writes fields and records (RFC 4180). */
class CsvDialect {
  constructor(private readonly separator: CsvSeparator) {}

  record(fields: readonly string[]): string {
    return `${fields.join(this.separator)}${LINE_END}`;
  }

  /** A null is an empty field, and an empty text two quotes, so the two can be told apart. */
  value(cell: CellValue): string {
    if (cell.kind === "null") return "";
    const text = cell.fullText();
    return cell.kind === "number" ? this.quotedIfNeeded(text) : this.text(text);
  }

  /** A text that would start a formula gets an apostrophe in front, which changes it for a program reading it. */
  text(text: string): string {
    if (FORMULA_START.test(text)) return this.quoted(`'${text}`);
    return text === "" ? this.quoted(text) : this.quotedIfNeeded(text);
  }

  private quotedIfNeeded(text: string): string {
    const isAmbiguous =
      text.includes(this.separator) || text.includes('"') || text.includes("\r") || text.includes("\n");
    return isAmbiguous ? this.quoted(text) : text;
  }

  private quoted(text: string): string {
    return `"${text.replaceAll('"', '""')}"`;
  }
}

/**
 * A `TabularSource` as a CSV file: the rows it held when the document was made, read in one go so that a live source
 * cannot change halfway.
 *
 * - Each value is its exact, whole text, with a decimal point: never the shortened or localized one.
 * - A null is an empty field; an empty text is `""`.
 * - **Formulas are defused**: a text or a header that starts with `=`, `+`, `-`, `@`, a tab or a line break is
 *   written quoted, behind an apostrophe, so a spreadsheet does not run it. A program that reads the file gets the
 *   apostrophe as part of the text. Numbers are never touched.
 */
export class CsvDocument {
  private constructor(
    private readonly parts: string[],
    readonly rowCount: number,
  ) {}

  static of(source: TabularSource, { separator = ",", hasByteOrderMark = true }: CsvOptions = {}): CsvDocument {
    const dialect = new CsvDialect(separator);
    const { columns } = source;
    const { rowCount } = source.getSnapshot();
    const parts = hasByteOrderMark ? [BYTE_ORDER_MARK] : [];
    if (columns.length === 0) return new CsvDocument(parts, 0);
    parts.push(dialect.record(columns.map(({ name }) => dialect.text(name))));
    for (let row = 0; row < rowCount; row++) {
      parts.push(dialect.record(columns.map((_, column) => dialect.value(source.cell(row, column)))));
    }
    return new CsvDocument(parts, rowCount);
  }

  toBlob(): Blob {
    return new Blob(this.parts, { type: "text/csv;charset=utf-8" });
  }
}
