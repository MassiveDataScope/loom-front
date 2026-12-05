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
