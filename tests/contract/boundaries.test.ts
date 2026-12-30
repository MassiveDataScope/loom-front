import { join } from "node:path";
import { ESLint, type Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
// Without types: they are of files that exist, and these do not.
const eslint = new ESLint({ cwd: ROOT, overrideConfig: tseslint.configs.disableTypeChecked as Linter.Config });

async function restrictedImports(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === "@typescript-eslint/no-restricted-imports")
    .map((message) => message.message);
}

const importOf = (specifier: string, name = "x") =>
  `import { ${name} } from "${specifier}";\nexport const a = ${name};`;
const typeImportOf = (specifier: string, name = "X") =>
  `import type { ${name} } from "${specifier}";\nexport type A = ${name};`;

describe("layer boundaries (constitution IV)", () => {
  it.each([
    ["src/core/x.ts", importOf("react")],
    ["src/core/x.ts", importOf("../http")],
    ["src/http/x.ts", importOf("react")],
    ["src/http/x.ts", importOf("apache-arrow")],
    ["src/http/x.ts", importOf("../arrow")],
    ["src/data/x.ts", importOf("apache-arrow")],
    ["src/data/x.ts", importOf("react")],
    ["src/arrow/x.ts", importOf("react")],
    ["src/arrow/x.ts", importOf("../http")],
    ["src/react/x.ts", importOf("../arrow")],
    ["src/react/x.ts", importOf("apache-arrow")],
    ["src/react/x.ts", typeImportOf("apache-arrow")],
    ["src/react/x.ts", importOf("../http")],
    ["src/ui/x.ts", importOf("../http")],
    ["src/ui/x.ts", importOf("../arrow")],
    ["src/ui/x.ts", importOf("../grid")],
    ["src/ui/x.ts", importOf("../core")],
    ["src/grid/x.ts", importOf("../http")],
    ["src/grid/x.ts", importOf("../core")],
    ["src/grid/x.ts", importOf("../arrow")],
    ["src/arrow/x.ts", importOf("@massivedatascope/loom-front/core")],
    ["src/ui/x.ts", importOf("@periplo/core/ui")],
    ["src/core/x.ts", importOf("periplo-web/src/app/App")],
    ["src/grid/x.ts", importOf("../../../periplo/apps/web/src/app/App")],
    ["src/core/x.ts", importOf("lodash")],
    ["src/http/x.ts", importOf("axios")],
    ["src/arrow/x.ts", importOf("@tanstack/query-core")],
    ["src/ui/x.ts", importOf("react-dom")],
    ["src/ui/x.ts", importOf("@tanstack/react-virtual")],
    ["src/grid/x.ts", importOf("apache-arrow")],
    ["src/react/x.ts", importOf("react-dom/client")],
    ["src/charts/x.ts", importOf("../arrow")],
    ["src/charts/x.ts", importOf("../core")],
    ["src/charts/x.ts", importOf("@tanstack/react-virtual")],
    // One folder of the layer imports the drawing engine, and no other layer does.
    ["src/charts/x.ts", importOf("@tanstack/charts")],
    ["src/charts/x.ts", importOf("@tanstack/charts/canvas")],
    ["src/charts/x.ts", typeImportOf("@tanstack/charts")],
    ["src/grid/x.ts", importOf("@tanstack/charts")],
    ["src/ui/x.ts", importOf("@tanstack/charts/canvas")],
    ["src/charts/engine/x.ts", importOf("../../arrow")],
    ["src/session/x.ts", importOf("react")],
    ["src/session/x.ts", importOf("openapi-fetch")],
    ["src/session/x.ts", importOf("../http")],
    ["src/session/x.ts", importOf("../live")],
    ["src/react/x.ts", importOf("../session")],
    ["src/http/x.ts", typeImportOf("../session")],
    ["src/query/x.ts", importOf("../session")],
    ["src/query/x.ts", importOf("../http")],
    ["src/query/x.ts", importOf("@tanstack/react-virtual")],
    ["src/ui/x.ts", importOf("@tanstack/react-query")],
    ["src/react/x.ts", importOf("@tanstack/react-query")],
  ])("rejects a forbidden import in %s: %s", async (file, code) => {
    expect(await restrictedImports(file, code)).not.toEqual([]);
  });

  it.each([
    ["src/http/x.ts", importOf("../core")],
    ["src/http/x.ts", importOf("openapi-fetch")],
    ["src/arrow/x.ts", importOf("apache-arrow")],
    ["src/react/x.ts", typeImportOf("../arrow")],
    ["src/react/x.ts", importOf("react")],
    ["src/ui/x.ts", importOf("react")],
    ["src/ui/x.ts", typeImportOf("../core", "ApiError")],
    ["src/grid/x.ts", typeImportOf("../arrow")],
    ["src/grid/x.ts", importOf("../ui")],
    ["src/grid/x.ts", importOf("@tanstack/react-virtual")],
    ["tests/unit/x.test.ts", importOf("../../src/http")],
    ["src/ui/x.tsx", importOf("./Button.module.css")],
    ["src/ui/x.tsx", importOf("./column.js")],
    ["src/react/x.ts", importOf("react/jsx-runtime")],
    ["src/grid/x.ts", typeImportOf("@tanstack/react-virtual", "Range")],
    ["src/charts/x.ts", importOf("../grid/labels.js")],
    ["src/charts/x.ts", importOf("react")],
    ["src/charts/x.ts", typeImportOf("../core", "ApiError")],
    ["src/charts/engine/x.ts", importOf("@tanstack/charts/canvas")],
    ["src/charts/engine/x.ts", importOf("../point-reduction.js")],
    ["src/session/x.ts", importOf("../core")],
    ["src/react/x.ts", typeImportOf("../session")],
    ["src/query/x.ts", importOf("@tanstack/react-query")],
    ["src/query/x.ts", importOf("../ui")],
    ["src/query/x.ts", typeImportOf("../session")],
  ])("allows the declared dependency in %s: %s", async (file, code) => {
    expect(await restrictedImports(file, code)).toEqual([]);
  });
});

/**
 * The layer table of contracts/public-api.md, restated here on purpose: the test is the specification the lint
 * configuration must satisfy, not a copy of it. `types` are allowed as `import type` only.
 */
const LAYER_TABLE = {
  core: { values: [], types: [] },
  http: { values: ["core"], types: [] },
  data: { values: ["core"], types: [] },
  live: { values: ["core"], types: [] },
  session: { values: ["core"], types: [] },
  arrow: { values: ["core", "data"], types: [] },
  react: { values: ["core"], types: ["arrow", "session"] },
  ui: { values: [], types: ["core"] },
  grid: { values: ["data", "ui"], types: ["core", "arrow"] },
  charts: { values: ["data", "ui", "grid"], types: ["core"] },
  query: { values: ["core", "ui"], types: ["session"] },
  testing: { values: [], types: ["core", "arrow", "ui", "live", "session"] },
  "testing/vitest": { values: [], types: ["core", "data", "live", "session", "arrow", "ui", "testing"] },
} as const satisfies Record<string, { values: readonly string[]; types: readonly string[] }>;
type Layer = keyof typeof LAYER_TABLE;
const LAYER_NAMES = Object.keys(LAYER_TABLE) as Layer[];

const forbiddenValueImports = LAYER_NAMES.flatMap((from) =>
  LAYER_NAMES.filter((to) => to !== from && !(LAYER_TABLE[from].values as readonly string[]).includes(to)).map(
    (to) => [from, to] as const,
  ),
);
const forbiddenTypeImports = LAYER_NAMES.flatMap((from) =>
  LAYER_NAMES.filter(
    (to) =>
      to !== from &&
      !(LAYER_TABLE[from].values as readonly string[]).includes(to) &&
      !(LAYER_TABLE[from].types as readonly string[]).includes(to),
  ).map((to) => [from, to] as const),
);
const allowedTypeImports = LAYER_NAMES.flatMap((from) => LAYER_TABLE[from].types.map((to) => [from, to] as const));
const PRODUCT_IMPORTS = ["@periplo/core", "@periplo/core/ui", "periplo-web", "../../../periplo/apps/web/src/main"];

describe("every pair of the layer table (US5)", () => {
  it.each(forbiddenValueImports)("src/%s may not import %s at run time", async (from, to) => {
    expect(await restrictedImports(`src/${from}/x.ts`, importOf(`../${to}`))).not.toEqual([]);
    expect(await restrictedImports(`src/${from}/deep/x.ts`, importOf(`../../${to}/index.js`))).not.toEqual([]);
  });

  it.each(forbiddenTypeImports)("src/%s may not even import types from %s", async (from, to) => {
    expect(await restrictedImports(`src/${from}/x.ts`, typeImportOf(`../${to}`))).not.toEqual([]);
  });

  it.each(allowedTypeImports)("src/%s may import types from %s", async (from, to) => {
    expect(await restrictedImports(`src/${from}/x.ts`, typeImportOf(`../${to}`))).toEqual([]);
  });

  it.each(LAYER_NAMES.flatMap((layer) => PRODUCT_IMPORTS.map((product) => [layer, product] as const)))(
    "src/%s never imports the product %s",
    async (layer, product) => {
      expect(await restrictedImports(`src/${layer}/x.ts`, importOf(product))).not.toEqual([]);
    },
  );
});

describe("the real source (US5)", () => {
  it("respects the layer boundaries in every file under src/", async () => {
    const results = await eslint.lintFiles(["src/**/*.{ts,tsx}"]);
    const violations = results.flatMap((result) =>
      result.messages
        .filter((message) => message.ruleId === "@typescript-eslint/no-restricted-imports")
        .map((message) => `${result.filePath.slice(ROOT.length + 1)}:${message.line}: ${message.message}`),
    );
    expect(violations).toEqual([]);
  }, 60_000);
});
