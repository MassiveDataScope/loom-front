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
    file: "src/grid/ResultsGrid.tsx",
    name: "keepMounted",
    motive: "framework",
    why: "builds the rangeExtractor callback @tanstack/react-virtual asks for",
  },
  { file: "src/grid/ResultsGrid.tsx", name: "clamp", motive: "pure", why: "bounds a number between two others" },
  { file: "src/ui/Tabs.tsx", name: "tabDomId", motive: "pure", why: "the DOM id of a tab, from its id" },
  { file: "src/ui/Tabs.tsx", name: "panelDomId", motive: "pure", why: "the DOM id of a tab panel, from its tab id" },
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

  /** Module-level function declarations and `const name = () => …` / `function` expressions in one file. */
  functionsIn(file: string, text: string): ModuleFunction[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
    return source.statements.flatMap((statement) =>
      this.namesOf(statement).map((name) => ({ file, name })),
    );
  }

  private namesOf(statement: ts.Statement): string[] {
    if (ts.isFunctionDeclaration(statement)) return statement.name ? [statement.name.text] : ["default"];
    if (!ts.isVariableStatement(statement)) return [];
    return statement.declarationList.declarations
      .filter((declaration) => declaration.initializer !== undefined && this.isFunction(declaration.initializer))
      .map((declaration) => declaration.name.getText());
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
