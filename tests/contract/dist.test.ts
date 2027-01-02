import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, join, normalize } from "node:path";
import { gzipSync } from "node:zlib";
import ts from "typescript";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Documentation } from "../support/documentation";
import { IsolatedConsumer } from "../support/isolated-consumer";
import { SourceTree } from "../support/source-tree";

/**
 * The package as it is distributed (FR-017, FR-022). Runs after `npm run build`, through `npm run test:dist`;
 * the default test run leaves it out because `dist/` does not exist yet.
 */
const ROOT = join(import.meta.dirname, "..", "..");
const DIST = join(ROOT, "dist");
const PACKAGE = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  name: string;
  exports: Record<string, string | { types: string; import: string }>;
};

/** What a product downloads for its session, and what the closing warning adds to it (spec 010, SC-007). */
const SESSION_BUDGET_BYTES = 5 * 1024;
const WARNING_BUDGET_BYTES = 2.5 * 1024;
/** The query layer's own code: not TanStack Query, React, `ui` or `core` (spec 014, delivery 2). */
const QUERY_BUDGET_BYTES = 3.5 * 1024;
/** What tables and listings add to `ui` (spec 014, delivery 3). */
const LISTING_BUDGET_BYTES = 4 * 1024;
const LISTING_PIECES = [
  "DataTable",
  "Pagination",
  "CursorPagination",
  "FacetList",
  "FilterTags",
  "DEFAULT_PAGINATION_LABELS",
  "DEFAULT_CURSOR_PAGINATION_LABELS",
  "DEFAULT_FILTER_TAGS_LABELS",
  "SELECTION_SOURCES",
  "SORT_DIRECTIONS",
  "BulkActions",
  "DEFAULT_BULK_ACTIONS_LABELS",
  "DEFAULT_TABLE_CHECKS_LABELS",
];
const QUERY_LAYER = ["QueryStore", "QueryStoreProvider", "useRead", "useCommand", "QueryView", "DEFAULT_QUERY_LABELS"];
/** What the form kit adds to `ui`, beyond the pieces it composes (spec 014, delivery 4). */
const FORMS_BUDGET_BYTES = 3.75 * 1024;
const FORMS_COMPOSED = ["Button", "Dialog"];
const FORMS_KIT = [
  "Form",
  "TextField",
  "SelectField",
  "CheckboxField",
  "RadioField",
  "DateField",
  "PeriodField",
  "ConfirmDialog",
  "TextAreaField",
  "NumberField",
  "FileField",
  "DEFAULT_FILE_FIELD_LABELS",
  "DEFAULT_FORM_LABELS",
  "DEFAULT_PERIOD_LABELS",
  "DEFAULT_CONFIRM_DIALOG_LABELS",
];
/** What the CSV file and its button add, and what `Can` adds (spec 014, delivery 6a). */
const CSV_BUDGET_BYTES = 1.5 * 1024;
const CAN_BUDGET_BYTES = 0.3 * 1024;
const CSV_PIECES = ["CsvButton", "DEFAULT_CSV_BUTTON_LABELS"];
/** What a product downloads the first time it asks for a chart as an image (spec 014, delivery 6b). */
const IMAGE_BUDGET_BYTES = 2 * 1024;
/**
 * What the span adds to the charts that take it (spec 014, delivery 6c). It lives inside them, so it is measured against
 * what the three downloaded before it, at commit 966258f and compressed on Linux as in CI: a Mac's zlib gives 24 B less.
 * What was added to those three later and is not the span's: 53 B of fixes to every chart, 34 B of `Button`, which
 * learnt to be busy, 58 B of the labels a column may carry, and 419 B of the table of rows, which this
 * sum counts though a chart loads it only when opened: it says whether a cell was copied, and carries its own words,
 * which every chart used to download at once.
 */
const SPAN_BUDGET_BYTES = 2.5 * 1024;
const SPAN_CHARTS = ["LineChart", "AreaChart", "RangeChart"];
const SPAN_CHARTS_BEFORE_BYTES = 22_191 + 53 + 34 + 58 + 419;
const COOKIE_SESSION = ["Session", "CookieSessionGateway", "WebSessionTabs"];
const TOKEN_SESSION = ["Session", "TokenSessionGateway", "WebSessionTabs"];
const CLOSING_WARNING = ["SessionExpiry", "WebPersonActivity"];
const JSX = ["react/jsx-runtime"];
/** Every package each entry may load at run time, following its shared chunks (constitution IV). */
const ALLOWED_EXTERNALS: Record<string, readonly string[]> = {
  "core.js": [],
  "http.js": ["openapi-fetch"],
  "data.js": [],
  "live.js": [],
  "session.js": [],
  "arrow.js": ["apache-arrow"],
  "react.js": ["react", ...JSX],
  "ui.js": ["react", ...JSX],
  "grid.js": ["react", ...JSX, "@tanstack/react-virtual"],
  // react-virtual arrives with the table of a chart, which is loaded only when somebody opens it.
  "charts.js": [
    "react",
    ...JSX,
    "@tanstack/react-virtual",
    "@tanstack/charts",
    "@tanstack/charts/canvas",
    "@tanstack/charts/scales/linear",
    "@tanstack/charts/scales/time",
  ],
  "query.js": ["react", ...JSX, "@tanstack/react-query"],
  "testing.js": ["apache-arrow"],
  "testing/vitest.js": ["vitest", "apache-arrow"],
};

/** The entries only tests load: the doubles, and the batteries that run under Vitest. */
const TESTING_ENTRIES = ["testing.js", "testing/vitest.js"];

/**
 * Text only the testing entries carry (the batteries' suite titles, the doubles' error names): minification keeps
 * string literals, so testing code copied into a production entry still shows them.
 */
const TESTING_MARKERS = [" honours the ", "ScriptedRefusalError", "ScriptedStreamError", "no start is held"] as const;

/** The production entries: none of them may reach a chunk of a testing entry (FR-009). */
const PRODUCTION_ENTRIES = Object.keys(ALLOWED_EXTERNALS).filter((entry) => !TESTING_ENTRIES.includes(entry));

type Loading = "eventually" | "at once";

/** The built `dist/`: which files and packages each entry loads, and what it exports. */
class BuiltPackage {
  constructor(private readonly root: string) {}

  /**
   * The built files an entry loads: itself and every relative chunk it reaches.
   *
   * @param loading - `"eventually"` follows `import()` too; `"at once"` only what loads with the entry.
   */
  filesReachedFrom(entry: string, loading: Loading = "eventually"): Set<string> {
    const seen = new Set<string>();
    const pending = [join(this.root, entry)];
    for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
      if (seen.has(file)) continue;
      seen.add(file);
      for (const specifier of this.specifiersOf(file, loading)) {
        if (specifier.startsWith(".")) pending.push(normalize(join(dirname(file), specifier)));
      }
    }
    return seen;
  }

  /** Packages an entry loads, through every relative chunk it reaches. */
  externalsOf(entry: string, loading: Loading = "eventually"): Set<string> {
    return new Set(
      [...this.filesReachedFrom(entry, loading)].flatMap((file) =>
        this.specifiersOf(file, loading).filter((specifier) => !specifier.startsWith(".")),
      ),
    );
  }

  /** The names an entry exports: `export { a, b as c }` gives `a` and `c`. */
  exportedNamesOf(entry: string): string[] {
    const source = readFileSync(join(this.root, entry), "utf8");
    return [...source.matchAll(/export\s*\{([^}]*)\}/g)].flatMap((match) =>
      (match[1] ?? "")
        .split(",")
        .map(
          (part) =>
            part
              .trim()
              .split(/\s+as\s+/)
              .pop() ?? "",
        )
        .filter(Boolean),
    );
  }

  /** Run-time import specifiers of a built module: imports and re-exports, never `import type`. */
  private specifiersOf(file: string, loading: Loading): string[] {
    const source = readFileSync(file, "utf8");
    const forms = [/(?:^|[;}\s])(?:import|export)\s*(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/g];
    if (loading === "eventually") forms.push(/\bimport\(\s*["'`]([^"'`]+)["'`]/g);
    return forms.flatMap((form) => [...source.matchAll(form)].map((match) => match[1] ?? ""));
  }

  /**
   * Bytes a product downloads for these names: bundled, tree-shaken, minified and compressed.
   *
   * @param isElsewhere - What is left out, as downloaded for another reason: a package or a built file.
   */
  async downloadOf(
    entry: string,
    names: readonly string[],
    isElsewhere: (id: string) => boolean = () => false,
  ): Promise<number> {
    const id = "virtual:product";
    const output = await build({
      configFile: false,
      logLevel: "silent",
      plugins: [
        {
          name: "product",
          // Before Vite's own resolver, which would turn a package into its file.
          enforce: "pre",
          resolveId: (source, importer) => {
            if (source === id) return id;
            const file = source.startsWith(".") && importer ? normalize(join(dirname(importer), source)) : source;
            return isElsewhere(file) ? { id: file, external: true } : null;
          },
          load: (source) =>
            source === id ? `export { ${names.join(", ")} } from ${JSON.stringify(join(DIST, entry))};` : null,
        },
      ],
      build: {
        write: false,
        minify: "esbuild",
        target: "es2022",
        rollupOptions: { input: id, preserveEntrySignatures: "strict" },
      },
    });
    const chunks = [output].flat().flatMap((result) => ("output" in result ? result.output : []));
    const code = chunks.flatMap((chunk) => (chunk.type === "chunk" ? [chunk.code] : []));
    if (code.length === 0) throw new Error(`Nothing was bundled for ${names.join(", ")}`);
    return code.reduce((total, text) => total + gzipSync(text).length, 0);
  }
}

const built = new BuiltPackage(DIST);

describe("the built package", () => {
  it.each(Object.entries(ALLOWED_EXTERNALS))("%s loads nothing outside %j at run time", (entry, allowed) => {
    expect([...built.externalsOf(entry)].filter((name) => !allowed.includes(name))).toEqual([]);
  });

  it("keeps the testing entries out of every production entry (FR-009)", () => {
    // Shared files and string literals, not names: the build minifies the names of what it bundles, never its text.
    const testingFiles = new Set(TESTING_ENTRIES.flatMap((entry) => [...built.filesReachedFrom(entry)]));
    const testingSource = [...testingFiles].map((file) => readFileSync(file, "utf8")).join("\n");
    for (const marker of TESTING_MARKERS) expect(testingSource, marker).toContain(marker);
    for (const entry of PRODUCTION_ENTRIES) {
      const entryFiles = [...built.filesReachedFrom(entry)];
      expect(entryFiles.length, entry).toBeGreaterThan(0);
      expect([...built.externalsOf(entry)], entry).not.toContain("vitest");
      expect(
        entryFiles.filter((file) => testingFiles.has(file)),
        entry,
      ).toEqual([]);
      const marked = entryFiles.filter((file) =>
        TESTING_MARKERS.some((marker) => readFileSync(file, "utf8").includes(marker)),
      );
      expect(marked, entry).toEqual([]);
    }
  });

  it("sees what it guards: the chunk ui and grid share is found as shared", () => {
    const uiFiles = built.filesReachedFrom("ui.js");
    expect([...built.filesReachedFrom("grid.js")].filter((file) => uiFiles.has(file)).length).toBeGreaterThan(0);
  });

  it.each([
    ["a cookie", COOKIE_SESSION],
    ["a token", TOKEN_SESSION],
  ])("costs a product with %s at most 5 kB for its session", async (_credential, names) => {
    expect(await built.downloadOf("session.js", names)).toBeLessThanOrEqual(SESSION_BUDGET_BYTES);
  });

  it("adds at most 2.5 kB for the closing warning, only to a product that uses it", async () => {
    const session = await built.downloadOf("session.js", COOKIE_SESSION);
    const withWarning = await built.downloadOf("session.js", [...COOKIE_SESSION, ...CLOSING_WARNING]);
    expect(withWarning).toBeGreaterThan(session);
    expect(withWarning - session).toBeLessThanOrEqual(WARNING_BUDGET_BYTES);
  });

  it("adds at most 4 kB to ui for tables and listings", async () => {
    const isPackage = (id: string) => /^[@a-z]/.test(id);
    const all = built.exportedNamesOf("ui.js");
    const before = all.filter((name) => !LISTING_PIECES.includes(name));
    expect(all.length - before.length).toBe(LISTING_PIECES.length);
    const added =
      (await built.downloadOf("ui.js", all, isPackage)) - (await built.downloadOf("ui.js", before, isPackage));
    expect(added).toBeGreaterThan(1024);
    expect(added).toBeLessThanOrEqual(LISTING_BUDGET_BYTES);
  });

  it("adds at most 3.5 kB of its own for reading and sending", async () => {
    const shared = new Set([...built.filesReachedFrom("ui.js"), ...built.filesReachedFrom("core.js")]);
    const bytes = await built.downloadOf("query.js", QUERY_LAYER, (id) => shared.has(id) || /^[@a-z]/.test(id));
    expect(bytes).toBeGreaterThan(1024);
    expect(bytes).toBeLessThanOrEqual(QUERY_BUDGET_BYTES);
  });

  it("adds at most 3.75 kB to ui for forms and dates", async () => {
    const isPackage = (id: string) => /^[@a-z]/.test(id);
    const composed = await built.downloadOf("ui.js", FORMS_COMPOSED, isPackage);
    const withForms = await built.downloadOf("ui.js", [...FORMS_COMPOSED, ...FORMS_KIT], isPackage);
    expect(withForms - composed).toBeGreaterThan(1024);
    expect(withForms - composed).toBeLessThanOrEqual(FORMS_BUDGET_BYTES);
  });

  it("adds at most 1.5 kB to grid for the CSV file and its button", async () => {
    // `ui` is what the button borrows: a product with a grid has it already.
    const uiFiles = built.filesReachedFrom("ui.js");
    const isElsewhere = (id: string) => uiFiles.has(id) || /^[@a-z]/.test(id);
    const all = built.exportedNamesOf("grid.js");
    const before = all.filter((name) => !CSV_PIECES.includes(name));
    expect(all.length - before.length).toBe(CSV_PIECES.length);
    const added =
      (await built.downloadOf("grid.js", all, isElsewhere)) - (await built.downloadOf("grid.js", before, isElsewhere));
    expect(added).toBeGreaterThan(512);
    expect(added).toBeLessThanOrEqual(CSV_BUDGET_BYTES);
  });

  it("adds at most 0.3 kB to react for `Can`", async () => {
    const isPackage = (id: string) => /^[@a-z]/.test(id);
    const all = built.exportedNamesOf("react.js");
    const before = all.filter((name) => name !== "Can");
    expect(all.length - before.length).toBe(1);
    const added =
      (await built.downloadOf("react.js", all, isPackage)) - (await built.downloadOf("react.js", before, isPackage));
    expect(added).toBeGreaterThan(0);
    expect(added).toBeLessThanOrEqual(CAN_BUDGET_BYTES);
  });

  it("loads a chart's table, and what only the table needs, when it is opened", () => {
    expect([...built.externalsOf("charts.js", "at once")]).not.toContain("@tanstack/react-virtual");
    expect([...built.externalsOf("charts.js")]).toContain("@tanstack/react-virtual");
  });

  it("loads the code of a chart as an image only when one is asked for, in at most 2 kB", async () => {
    const drawsPicture = (file: string) => readFileSync(file, "utf8").includes("image/png");
    const atOnce = built.filesReachedFrom("charts.js", "at once");
    const later = [...built.filesReachedFrom("charts.js")].filter((file) => !atOnce.has(file));
    expect([...atOnce].filter(drawsPicture)).toEqual([]);
    const [picture, ...others] = later.filter(drawsPicture).map((file) => basename(file));
    if (picture === undefined) throw new Error("No file of charts draws a picture");
    expect(others).toEqual([]);

    // Its own code alone: not packages, nor what charts has already loaded by then.
    const isElsewhere = (id: string) => atOnce.has(id) || /^[@a-z]/.test(id);
    const bytes = await built.downloadOf(picture, built.exportedNamesOf(picture), isElsewhere);
    expect(bytes).toBeGreaterThan(1024);
    expect(bytes).toBeLessThanOrEqual(IMAGE_BUDGET_BYTES);
  });

  it("adds at most 2.5 kB to line, area and range charts for their span", async () => {
    const isPackage = (id: string) => /^[@a-z]/.test(id);
    const added = (await built.downloadOf("charts.js", SPAN_CHARTS, isPackage)) - SPAN_CHARTS_BEFORE_BYTES;
    expect(added).toBeGreaterThan(1024);
    expect(added).toBeLessThanOrEqual(SPAN_BUDGET_BYTES);
  });

  it("publishes no type that mentions the drawing engine (FR-017)", () => {
    const declarations = new SourceTree(join(DIST, "types")).files((name) => name.endsWith(".d.ts"));
    expect(declarations.length).toBeGreaterThan(0);
    expect(declarations.filter((file) => readFileSync(file, "utf8").includes("@tanstack/charts"))).toEqual([]);
  });

  it("points every export at a file that exists", () => {
    const targets = Object.values(PACKAGE.exports).flatMap((target) =>
      typeof target === "string" ? [target] : [target.types, target.import],
    );
    expect(targets).toHaveLength(29);
    for (const target of targets) expect(existsSync(join(ROOT, target)), target).toBe(true);
  });

  it("packs only dist/, the guides, the skill, the licence, the readme and package.json", () => {
    const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    const [pack] = JSON.parse(output) as { files: { path: string }[] }[];
    const paths = (pack?.files ?? []).map((file) => file.path);
    const documentation = Documentation.ofRepository();
    const skill = "skills/loom-front/SKILL.md";
    const loose = ["LICENSE", "README.md", "package.json"];
    expect(documentation.guides()).not.toEqual([]);
    expect(paths).toEqual(expect.arrayContaining(["dist/tokens.css", "dist/styles.css"]));
    expect(paths.filter((path) => !path.startsWith("dist/")).sort()).toEqual(
      [...loose, "docs/README.md", ...documentation.guides(), skill].sort(),
    );
    expect(documentation.linksLeaving(paths)).toEqual([]);
    const cited = documentation.citedPaths(skill, PACKAGE.name);
    expect(cited.filter((cite) => !paths.some((path) => path === cite || path.startsWith(`${cite}/`)))).toEqual([]);
  });
});

/** A consumer's file, inside this package so its own name resolves through `exports` (self-reference). */
const CONSUMER = join(ROOT, "tests", "contract", "__consumer__.ts");
const CONSUMER_SOURCE = `
import { ApiError } from "${PACKAGE.name}/core";
import { LoomClient } from "${PACKAGE.name}/http";
import { JsonTable, type TabularSource } from "${PACKAGE.name}/data";
import { ResultBuffer } from "${PACKAGE.name}/arrow";
import { useQuerySession } from "${PACKAGE.name}/react";
import { Column, ColumnType, ErrorNotice, ThemePreference } from "${PACKAGE.name}/ui";
import { ResultsGrid, type GridColumn } from "${PACKAGE.name}/grid";
import { LineChart, type ChartSeries } from "${PACKAGE.name}/charts";
import { MemoryCsrfTokenSource } from "${PACKAGE.name}/testing";
import { describeCsrfTokenSourceContract } from "${PACKAGE.name}/testing/vitest";
import { QueryStore, useRead, type Read } from "${PACKAGE.name}/query";

const header: GridColumn = { index: 0, column: new Column("id", ColumnType.parse("int64")) };
const status: number = ApiError.fromClientFailure("over_budget", "message").status;
const csrf: string | null = new MemoryCsrfTokenSource("a-token").loadCsrfToken();
const sources: TabularSource[] = [new JsonTable({ columns: [{ name: "id", type: "int64" }] }), new ResultBuffer()];
// The one expected error: if types were lost to \`any\`, this would compile.
const wrong: number = header.column.name;

const one: Read<number> = { key: ["one"], load: async () => 1 };
const series: ChartSeries = { column: "id", label: "Id", color: 2 };

export { QueryStore, useRead, one, LineChart, series, LoomClient, ResultBuffer, useQuerySession, ErrorNotice, ThemePreference, ResultsGrid, describeCsrfTokenSourceContract, status, csrf, sources, wrong };
`;

function diagnosticsFor(options: ts.CompilerOptions): string[] {
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile.bind(host);
  const getSourceFile = host.getSourceFile.bind(host);
  host.readFile = (file) => (normalize(file) === CONSUMER ? CONSUMER_SOURCE : readFile(file));
  host.fileExists = (file) => normalize(file) === CONSUMER || ts.sys.fileExists(file);
  host.getSourceFile = (file, language, ...rest) =>
    normalize(file) === CONSUMER
      ? ts.createSourceFile(file, CONSUMER_SOURCE, language)
      : getSourceFile(file, language, ...rest);
  const program = ts.createProgram([CONSUMER], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
}

const BASE: ts.CompilerOptions = {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  target: ts.ScriptTarget.ES2022,
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
  jsx: ts.JsxEmit.ReactJSX,
  types: [],
};

describe("the published types", () => {
  it.each([
    ["NodeNext", { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext }],
    ["Bundler", { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }],
  ] as const)(
    "reach a %s consumer whole, never as any",
    (_, resolution) => {
      expect(diagnosticsFor({ ...BASE, ...resolution })).toEqual(["Type 'string' is not assignable to type 'number'."]);
    },
    60_000,
  );
});

/** What a product with no Arrow installs: the peers of `ui`, `grid`, `react` and `query`, and their types. */
const PEERS_WITHOUT_ARROW = [
  "react",
  "@types/react",
  "csstype",
  "@tanstack/react-query",
  "@tanstack/query-core",
  "@tanstack/react-virtual",
  "@tanstack/virtual-core",
];
const NO_ARROW_SOURCE = ["ui", "grid", "react", "query"]
  .map((entry) => `export * as ${entry} from "${PACKAGE.name}/${entry}";`)
  .join("\n");

/** A host that forwards what it may not have to each optional prop it commonly does that with. */
const FORWARDING_SOURCE = `
import type * as ui from "${PACKAGE.name}/ui";
import type { CsvButtonProps, ResultsGridProps } from "${PACKAGE.name}/grid";
import type { QueryViewProps } from "${PACKAGE.name}/query";

type Field = "hint" | "error";
export const form: Pick<ui.FormProps, "violations" | "labels"> = { violations: undefined, labels: undefined };
export const text: Pick<ui.TextFieldProps, Field> = { hint: undefined, error: undefined };
export const select: Pick<ui.SelectFieldProps, Field> = { hint: undefined, error: undefined };
export const checkbox: Pick<ui.CheckboxFieldProps, Field> = { hint: undefined, error: undefined };
export const date: Pick<ui.DateFieldProps, Field> = { hint: undefined, error: undefined };
export const area: Pick<ui.TextAreaFieldProps, Field> = { hint: undefined, error: undefined };
export const amount: Pick<ui.NumberFieldProps, Field | "unit"> = { hint: undefined, error: undefined, unit: undefined };
export const file: Pick<
  ui.FileFieldProps,
  Field | "accept" | "multiple" | "maxBytes" | "required" | "disabled" | "labels"
> = {
  hint: undefined,
  error: undefined,
  accept: undefined,
  multiple: undefined,
  maxBytes: undefined,
  required: undefined,
  disabled: undefined,
  labels: undefined,
};
export const button: Pick<ui.ButtonProps, "isBusy"> = { isBusy: undefined };
export const radio: Pick<ui.RadioFieldProps, Field> = { hint: undefined, error: undefined };
export const period: Pick<ui.PeriodFieldProps, Field | "labels"> = {
  hint: undefined,
  error: undefined,
  labels: undefined,
};
export const confirm: Pick<
  ui.ConfirmDialogProps,
  "isDangerous" | "isBusy" | "isConfirmDisabled" | "violations" | "children" | "labels"
> = {
  isDangerous: undefined,
  isBusy: undefined,
  isConfirmDisabled: undefined,
  violations: undefined,
  children: undefined,
  labels: undefined,
};
export const view: Pick<QueryViewProps<string>, "notFound" | "labels"> = { notFound: undefined, labels: undefined };
export const pages: Pick<ui.PaginationProps, "labels"> = { labels: undefined };
export const cursors: Pick<ui.CursorPaginationProps<string>, "labels"> = { labels: undefined };
export const tags: Pick<ui.FilterTagsProps, "labels"> = { labels: undefined };
export const table: Pick<ui.DataTableProps<string>, "checks"> = { checks: undefined };
export const checks: Pick<ui.TableChecks<string>, "isDisabled" | "labels"> = {
  isDisabled: undefined,
  labels: undefined,
};
export const bulk: Pick<ui.BulkActionsProps, "labels"> = { labels: undefined };
export const others: [
  Pick<ui.AccessDeniedProps, "labels">,
  Pick<ui.AccountMenuProps, "labels">,
  Pick<ui.CopyButtonProps, "labels">,
  Pick<ui.ErrorBoundaryProps, "labels">,
  Pick<ui.NoticeRegionProps, "labels">,
  Pick<ui.SessionExpiryDialogProps, "labels">,
  Pick<ui.SignInErrorProps, "labels">,
  Pick<CsvButtonProps, "labels">,
  Pick<ResultsGridProps, "labels">,
] = [
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
  { labels: undefined },
];
`;

/** A product that uses the whole package installs every peer of it. */
const EVERY_PEER = [
  ...PEERS_WITHOUT_ARROW,
  "apache-arrow",
  "@tanstack/charts",
  "vitest",
  "openapi-fetch",
  "openapi-typescript-helpers",
  "vite",
];
const EVERY_ENTRY_SOURCE = Object.entries(PACKAGE.exports)
  .filter(([, target]) => typeof target !== "string")
  .map(([key], index) => `export * as entry${index} from "${PACKAGE.name}/${key.slice("./".length)}";`)
  .join("\n");

const RESOLUTIONS = [
  ["NodeNext", { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext }],
  ["Bundler", { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler }],
] as const;

describe("a consumer without apache-arrow", () => {
  let consumer: IsolatedConsumer;
  beforeAll(() => {
    consumer = new IsolatedConsumer(ROOT, PACKAGE.name, PEERS_WITHOUT_ARROW);
  });
  afterAll(() => consumer.remove());

  it.each(RESOLUTIONS)(
    "compiles ui, grid, react and query as %s, checking every declaration",
    (name, resolution) => {
      const options = { ...BASE, ...resolution, skipLibCheck: false };
      expect(consumer.diagnosticsOf(`${name}.ts`, NO_ARROW_SOURCE, options)).toEqual([]);
    },
    60_000,
  );

  it("cannot reach apache-arrow, or the check above would pass falsely", () => {
    const [, resolution] = RESOLUTIONS[1];
    const source = 'export * from "apache-arrow";';
    expect(consumer.diagnosticsOf("arrow.ts", source, { ...BASE, ...resolution })).toEqual([
      expect.stringContaining("Cannot find module 'apache-arrow'"),
    ]);
  });

  it("may forward an undefined value under exactOptionalPropertyTypes", () => {
    const [, resolution] = RESOLUTIONS[1];
    const options = { ...BASE, ...resolution, exactOptionalPropertyTypes: true };
    expect(consumer.diagnosticsOf("forwarding.ts", FORWARDING_SOURCE, options)).toEqual([]);
  });
});

describe("a consumer of every entry", () => {
  let consumer: IsolatedConsumer;
  beforeAll(() => {
    consumer = new IsolatedConsumer(ROOT, PACKAGE.name, EVERY_PEER);
  });
  afterAll(() => consumer.remove());

  it.each(RESOLUTIONS)(
    "compiles them all as %s under exactOptionalPropertyTypes, checking every declaration",
    (name, resolution) => {
      const options = { ...BASE, ...resolution, skipLibCheck: false, exactOptionalPropertyTypes: true };
      // What a peer's own declarations say of this option is not the package's to fix.
      const own = consumer
        .diagnosticsOf(`${name}.ts`, EVERY_ENTRY_SOURCE, options)
        .filter((diagnostic) => diagnostic.includes(PACKAGE.name) || diagnostic.startsWith(name));
      expect(own).toEqual([]);
    },
    120_000,
  );
});

describe("the documented examples", () => {
  it("compile against the published types with exactOptionalPropertyTypes", () => {
    const folder = join(ROOT, "tests", "docs");
    const examples = new SourceTree(folder).files((name) => !name.includes(".test."));
    const program = ts.createProgram(examples, {
      ...BASE,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"],
      exactOptionalPropertyTypes: true,
      types: ["vite/client"],
    });
    // One example imports the library's source, which is not held to this option: only the examples are.
    const diagnostics = ts
      .getPreEmitDiagnostics(program)
      .filter((diagnostic) => diagnostic.file?.fileName.startsWith(folder) ?? true)
      .map((diagnostic) => {
        const about = diagnostic.file ? basename(diagnostic.file.fileName) : "(options)";
        return `${about}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")}`;
      });

    expect(examples.length).toBeGreaterThan(0);
    expect(diagnostics).toEqual([]);
  }, 60_000);
});

describe("the packed tarball", () => {
  it("passes publint, strict, and Are the Types Wrong for an ESM-only package", () => {
    expect(() => execFileSync("npm", ["run", "--silent", "check:package"], { cwd: ROOT, stdio: "pipe" })).not.toThrow();
  }, 120_000);
});
