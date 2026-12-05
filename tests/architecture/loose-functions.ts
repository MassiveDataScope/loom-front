import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

export type LooseFunctionMotive = "pure" | "framework" | "composition";

export interface AllowedLooseFunction {
  /** Path from the repository root, with forward slashes. */
  readonly file: string;
  readonly name: string;
  readonly motive: LooseFunctionMotive;
  readonly why: string;
}

/**
 * Module-level functions allowed outside a class, each with its motive (constitution III).
 * Components (`UpperCamelCase`) and hooks (`use…`) in `react/`, `ui/` and `grid/` need no entry.
 */
export const ALLOWED_LOOSE_FUNCTIONS: readonly AllowedLooseFunction[] = [
  {
    file: "src/arrow/cell-formatter.ts",
    name: "NULL_CELL.fullText",
    motive: "pure",
    why: "the CellValue contract's fullText of the one shared NULL cell: returns a constant",
  },
  {
    file: "src/grid/ResultsGrid.tsx",
    name: "keepMounted",
    motive: "framework",
    why: "builds the rangeExtractor callback @tanstack/react-virtual asks for",
  },
  { file: "src/grid/ResultsGrid.tsx", name: "clamp", motive: "pure", why: "bounds a number between two others" },
  {
    file: "src/grid/ResultsGrid.tsx",
    name: "shownStatus",
    motive: "pure",
    why: "the notice a host status and a buffer completeness call for; both are plain data",
  },
  { file: "src/grid/GridStatus.tsx", name: "isNotice", motive: "pure", why: "type guard over a status kind string" },
  { file: "src/ui/class-names.ts", name: "classNames", motive: "pure", why: "joins class name strings, skipping empty ones" },
  { file: "src/ui/Tabs.tsx", name: "tabDomId", motive: "pure", why: "the DOM id of a tab, from its list prefix and id" },
  { file: "src/ui/Tabs.tsx", name: "panelDomId", motive: "pure", why: "the DOM id of a tab panel, from its list prefix and tab id" },
];

export interface ModuleFunction {
  readonly file: string;
  readonly name: string;
}

const FRAMEWORK_LAYERS = ["src/react/", "src/ui/", "src/grid/"] as const;
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/;
const HOOK_NAME = /^use[A-Z][A-Za-z0-9]*$/;
const SOURCE_FILE = /\.tsx?$/;

/** Reads every module-level function of the library's source with the TypeScript parser. */
export class ModuleFunctionScanner {
  constructor(private readonly root: string) {}

  /** Every module-level function under `src/`. */
  scanSources(): ModuleFunction[] {
    return this.sourceFiles(join(this.root, "src")).flatMap((path) =>
      this.functionsIn(this.repositoryPath(path), readFileSync(path, "utf8")),
    );
  }

  /**
   * Module-level function declarations, `const name = () => …` / `function` expressions, functions held by a
   * module-level object literal, and an anonymous default export, in one file.
   */
  functionsIn(file: string, text: string): ModuleFunction[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    return source.statements.flatMap((statement) =>
      this.namesOf(statement).map((name) => ({ file, name })),
    );
  }

  private namesOf(statement: ts.Statement): string[] {
    if (ts.isFunctionDeclaration(statement)) return statement.name ? [statement.name.text] : ["default"];
    if (ts.isExportAssignment(statement)) return this.isFunction(statement.expression) ? ["default"] : [];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations.flatMap((declaration) => {
      const name = declaration.name.getText();
      const initializer = declaration.initializer;
      if (initializer === undefined) return [];
      if (this.isFunction(initializer)) return [name];
      if (ts.isObjectLiteralExpression(initializer)) return this.functionsInObject(name, initializer);
      return [];
    });
  }

  /** Functions a module-level object literal holds: `{ f: () => … }` and `{ f() {} }`, named `object.f`. */
  private functionsInObject(object: string, literal: ts.ObjectLiteralExpression): string[] {
    return literal.properties.flatMap((property) => {
      const isFunction =
        ts.isMethodDeclaration(property) || (ts.isPropertyAssignment(property) && this.isFunction(property.initializer));
      return isFunction && property.name ? [`${object}.${property.name.getText()}`] : [];
    });
  }

  private isFunction(node: ts.Expression): boolean {
    return ts.isArrowFunction(node) || ts.isFunctionExpression(node);
  }

  private sourceFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return this.sourceFiles(path);
      return SOURCE_FILE.test(entry.name) && !entry.name.endsWith(".d.ts") ? [path] : [];
    });
  }

  private repositoryPath(path: string): string {
    return relative(this.root, path).split(sep).join("/");
  }
}

/** Decides which module-level functions break constitution III. */
export class LooseFunctionRule {
  constructor(private readonly allowed: readonly AllowedLooseFunction[]) {}

  /** The functions that are neither a framework function by name nor registered with a motive. */
  violationsIn(functions: readonly ModuleFunction[]): ModuleFunction[] {
    return functions.filter((found) => !this.isFrameworkFunction(found) && !this.isRegistered(found));
  }

  /** Registered entries whose function no longer exists, so the list cannot rot. */
  staleEntriesFor(functions: readonly ModuleFunction[]): AllowedLooseFunction[] {
    return this.allowed.filter(
      (entry) => !functions.some((found) => found.file === entry.file && found.name === entry.name),
    );
  }

  private isFrameworkFunction(found: ModuleFunction): boolean {
    const inFrameworkLayer = FRAMEWORK_LAYERS.some((layer) => found.file.startsWith(layer));
    return inFrameworkLayer && (COMPONENT_NAME.test(found.name) || HOOK_NAME.test(found.name));
  }

  private isRegistered(found: ModuleFunction): boolean {
    return this.allowed.some((entry) => entry.file === found.file && entry.name === found.name);
  }
}
