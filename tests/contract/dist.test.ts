import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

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

const JSX = ["react/jsx-runtime"];
/** Every package each entry may load at run time, following its shared chunks (constitution IV). */
const ALLOWED_EXTERNALS: Record<string, readonly string[]> = {
  "core.js": [],
  "http.js": ["openapi-fetch"],
  "arrow.js": ["apache-arrow"],
  "react.js": ["react"],
  "ui.js": ["react", ...JSX],
  "grid.js": ["react", ...JSX, "@tanstack/react-virtual"],
};

/** Run-time import specifiers of a built module: static imports and re-exports, never `import type`. */
function specifiersOf(file: string): string[] {
  const source = readFileSync(file, "utf8");
  return [...source.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']/g)].map(
    (match) => match[1] ?? "",
  );
}

/** Packages an entry loads, through every relative chunk it reaches. */
function externalsOf(entry: string): Set<string> {
  const externals = new Set<string>();
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const specifier of specifiersOf(file)) {
      if (specifier.startsWith(".")) visit(normalize(join(dirname(file), specifier)));
      else externals.add(specifier);
    }
  };
  visit(join(DIST, entry));
  return externals;
}

describe("the built package", () => {
  it.each(Object.entries(ALLOWED_EXTERNALS))("%s loads only %j at run time", (entry, allowed) => {
    expect([...externalsOf(entry)].sort()).toEqual([...allowed].sort());
  });

  it("points every export at a file that exists", () => {
    const targets = Object.values(PACKAGE.exports).flatMap((target) =>
      typeof target === "string" ? [target] : [target.types, target.import],
    );
    expect(targets.length).toBe(15);
    for (const target of targets) expect(existsSync(join(ROOT, target)), target).toBe(true);
  });

  it("packs only dist/, the licence, the readme and package.json", () => {
    const output = execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: ROOT, encoding: "utf8" });
    const [pack] = JSON.parse(output) as { files: { path: string }[] }[];
    const paths = (pack?.files ?? []).map((file) => file.path);
    expect(paths).toEqual(expect.arrayContaining(["LICENSE", "README.md", "package.json", "dist/tokens.css", "dist/styles.css"]));
    expect(paths.filter((path) => !path.startsWith("dist/") && !["LICENSE", "README.md", "package.json"].includes(path))).toEqual([]);
  });
});

/** A consumer's file, inside this package so its own name resolves through `exports` (self-reference). */
const CONSUMER = join(ROOT, "tests", "contract", "__consumer__.ts");
const CONSUMER_SOURCE = `
import { ApiError } from "${PACKAGE.name}/core";
import { LoomClient } from "${PACKAGE.name}/http";
import { ResultBuffer } from "${PACKAGE.name}/arrow";
import { useQuerySession } from "${PACKAGE.name}/react";
import { Column, ColumnType, ErrorNotice, ThemePreference } from "${PACKAGE.name}/ui";
import { ResultsGrid, type GridColumn } from "${PACKAGE.name}/grid";

const header: GridColumn = { index: 0, column: new Column("id", ColumnType.parse("int64")) };
const status: number = ApiError.fromClientFailure("over_budget", "message").status;
// The one expected error: if types were lost to \`any\`, this would compile.
const wrong: number = header.column.name;

export { LoomClient, ResultBuffer, useQuerySession, ErrorNotice, ThemePreference, ResultsGrid, status, wrong };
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
  ] as const)("reach a %s consumer whole, never as any", (_, resolution) => {
    expect(diagnosticsFor({ ...BASE, ...resolution })).toEqual(["Type 'string' is not assignable to type 'number'."]);
  }, 60_000);
});
