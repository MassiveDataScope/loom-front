import { join } from "node:path";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const eslint = new ESLint({ cwd: ROOT });

async function restrictedImports(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId === "@typescript-eslint/no-restricted-imports")
    .map((message) => message.message);
}

const use = (specifier: string, name = "x") => `import { ${name} } from "${specifier}";\nexport const a = ${name};`;
const useType = (specifier: string, name = "X") => `import type { ${name} } from "${specifier}";\nexport type A = ${name};`;

describe("layer boundaries (constitution IV)", () => {
  it.each([
    ["src/core/x.ts", use("react")],
    ["src/core/x.ts", use("../http")],
    ["src/http/x.ts", use("react")],
    ["src/http/x.ts", use("apache-arrow")],
    ["src/http/x.ts", use("../arrow")],
    ["src/arrow/x.ts", use("react")],
    ["src/arrow/x.ts", use("../http")],
    ["src/react/x.ts", use("../arrow")],
    ["src/react/x.ts", use("apache-arrow")],
    ["src/react/x.ts", use("../http")],
    ["src/ui/x.ts", use("../http")],
    ["src/ui/x.ts", use("../arrow")],
    ["src/ui/x.ts", use("../grid")],
    ["src/ui/x.ts", use("../core")],
    ["src/grid/x.ts", use("../http")],
    ["src/grid/x.ts", use("../core")],
    ["src/grid/x.ts", use("../arrow")],
    ["src/arrow/x.ts", use("@massivedatascope/loom-front/core")],
    ["src/ui/x.ts", use("@periplo/core/ui")],
    ["src/core/x.ts", use("periplo-web/src/app/App")],
    ["src/grid/x.ts", use("../../../periplo/apps/web/src/app/App")],
    ["src/core/x.ts", use("lodash")],
    ["src/http/x.ts", use("axios")],
    ["src/arrow/x.ts", use("@tanstack/query-core")],
    ["src/ui/x.ts", use("react-dom")],
    ["src/ui/x.ts", use("@tanstack/react-virtual")],
    ["src/grid/x.ts", use("apache-arrow")],
    ["src/react/x.ts", use("react-dom/client")],
  ])("rejects a forbidden import in %s: %s", async (file, code) => {
    expect(await restrictedImports(file, code)).not.toEqual([]);
  });

  it.each([
    ["src/http/x.ts", use("../core")],
    ["src/http/x.ts", use("openapi-fetch")],
    ["src/arrow/x.ts", use("apache-arrow")],
    ["src/react/x.ts", useType("../arrow")],
    ["src/react/x.ts", useType("apache-arrow")],
    ["src/react/x.ts", use("react")],
    ["src/ui/x.ts", use("react")],
    ["src/ui/x.ts", useType("../core", "ApiError")],
    ["src/grid/x.ts", useType("../arrow")],
    ["src/grid/x.ts", use("../ui")],
    ["src/grid/x.ts", use("@tanstack/react-virtual")],
    ["tests/unit/x.test.ts", use("../../src/http")],
    ["src/ui/x.tsx", use("./Button.module.css")],
    ["src/ui/x.tsx", use("./column.js")],
    ["src/react/x.ts", use("react/jsx-runtime")],
    ["src/grid/x.ts", useType("@tanstack/react-virtual", "Range")],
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
  arrow: { values: ["core"], types: [] },
  react: { values: ["core"], types: ["arrow"] },
  ui: { values: [], types: ["core"] },
  grid: { values: ["ui"], types: ["core", "arrow"] },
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
    expect(await restrictedImports(`src/${from}/x.ts`, use(`../${to}`))).not.toEqual([]);
    expect(await restrictedImports(`src/${from}/deep/x.ts`, use(`../../${to}/index.js`))).not.toEqual([]);
  });

  it.each(forbiddenTypeImports)("src/%s may not even import types from %s", async (from, to) => {
    expect(await restrictedImports(`src/${from}/x.ts`, useType(`../${to}`))).not.toEqual([]);
  });

  it.each(allowedTypeImports)("src/%s may import types from %s", async (from, to) => {
    expect(await restrictedImports(`src/${from}/x.ts`, useType(`../${to}`))).toEqual([]);
  });

  it.each(LAYER_NAMES.flatMap((layer) => PRODUCT_IMPORTS.map((product) => [layer, product] as const)))(
    "src/%s never imports the product %s",
    async (layer, product) => {
      expect(await restrictedImports(`src/${layer}/x.ts`, use(product))).not.toEqual([]);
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
