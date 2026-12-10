import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { SourceTree } from "../support/source-tree";

/**
 * Words that only make sense in one product (an ETL's run states, a console's navigation, its state colours).
 * The library is agnostic of products (constitution I), so none of them may name anything it exports.
 * Common words that would match legitimate names (`table`, `key`, `snapshot` of `BufferSnapshot`) stay out.
 */
export const PRODUCT_TERMS = [
  "StatusSwatch",
  "ExecutionStatus",
  "EXECUTION_STATUSES",
  "swatch",
  "--nt-color-state-",
  "catalog",
  "discovery",
  "delta",
  "bucket",
  "pipeline",
  "construction",
  "join",
  "sql",
  "database",
  "rail",
  "sidebar",
  "spine",
  "nullbar",
] as const;

const CUSTOM_PROPERTY = /(--[\w-]+)\s*:/g;

/** What the library shows a consumer: the names every entry exports, and the custom properties of its tokens. */
export class ExportedSurface {
  private constructor(
    private readonly exported: readonly string[],
    private readonly customProperties: readonly string[],
  ) {}

  /** @param root - The repository root. */
  static read(root: string): ExportedSurface {
    const entries = new SourceTree(join(root, "src")).files((name) => name === "index.ts");
    const exported = entries.flatMap((entry) => ExportedSurface.exportedNamesIn(readFileSync(entry, "utf8")));
    const tokens = readFileSync(join(root, "src", "ui", "tokens.css"), "utf8");
    const customProperties = [...tokens.matchAll(CUSTOM_PROPERTY)].map((match) => match[1] ?? "");
    return new ExportedSurface(exported, customProperties);
  }

  /** Every exported name or custom property that contains a product term, as `name (term)`. */
  productTermsFound(terms: readonly string[]): string[] {
    return [...this.exported, ...this.customProperties].flatMap((name) =>
      terms.filter((term) => name.toLowerCase().includes(term.toLowerCase())).map((term) => `${name} (${term})`),
    );
  }

  private static exportedNamesIn(text: string): string[] {
    const source = ts.createSourceFile("index.ts", text, ts.ScriptTarget.ES2022, true);
    return source.statements.flatMap((statement) => {
      if (!ts.isExportDeclaration(statement) || !statement.exportClause || !ts.isNamedExports(statement.exportClause)) {
        return [];
      }
      return statement.exportClause.elements.map((element) => element.name.text);
    });
  }
}
