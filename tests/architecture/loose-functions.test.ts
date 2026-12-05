import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED_LOOSE_FUNCTIONS, LooseFunctionRule, ModuleFunctionScanner } from "./loose-functions";

const ROOT = join(import.meta.dirname, "..", "..");
const scanner = new ModuleFunctionScanner(ROOT);
const rule = new LooseFunctionRule(ALLOWED_LOOSE_FUNCTIONS);

describe("module-level functions (constitution III)", () => {
  it("every one in src/ has an owner, a framework name or a registered motive", () => {
    const violations = rule.violationsIn(scanner.scanSources()).map(({ file, name }) => `${file}: ${name}`);
    expect(violations, "give these an owner, or register them with a motive").toEqual([]);
  });

  it("every registered entry still exists", () => {
    expect(rule.staleEntriesFor(scanner.scanSources())).toEqual([]);
  });

  it("flags a new loose function in a non-framework layer, naming file and function", () => {
    const found = scanner.functionsIn("src/arrow/x.ts", "export function totalOf(values: number[]) { return values.length; }");
    expect(rule.violationsIn(found)).toEqual([{ file: "src/arrow/x.ts", name: "totalOf" }]);
  });

  it("flags arrow functions assigned at module level too", () => {
    const found = scanner.functionsIn("src/core/x.ts", "export const totalOf = (values: number[]) => values.length;");
    expect(rule.violationsIn(found)).toEqual([{ file: "src/core/x.ts", name: "totalOf" }]);
  });

  it("accepts components and hooks only in the framework layers", () => {
    const inUi = scanner.functionsIn("src/ui/x.tsx", "export function Badge() { return null; }\nexport function useBadge() {}");
    expect(rule.violationsIn(inUi)).toEqual([]);

    const inHttp = scanner.functionsIn("src/http/x.ts", "export function Badge() { return null; }");
    expect(rule.violationsIn(inHttp)).toEqual([{ file: "src/http/x.ts", name: "Badge" }]);
  });

  it("accepts a function registered with its motive", () => {
    const registered = new LooseFunctionRule([
      { file: "src/grid/x.ts", name: "clamp", motive: "pure", why: "pure over primitives" },
    ]);
    const found = scanner.functionsIn("src/grid/x.ts", "function clamp(v: number) { return v; }");
    expect(registered.violationsIn(found)).toEqual([]);
  });

  it("ignores methods, classes and non-function constants", () => {
    const found = scanner.functionsIn(
      "src/core/x.ts",
      "export class Owner { method() {} }\nexport const LIMIT = 3;\nexport const KINDS = ['a'] as const;",
    );
    expect(found).toEqual([]);
  });

  it("flags functions hidden in a module-level object literal (altitude review)", () => {
    const found = scanner.functionsIn(
      "src/core/x.ts",
      "export const helpers = { totalOf: (v: number[]) => v.length, sumOf(v: number[]) { return 0; }, LIMIT: 3 };",
    );
    expect(found).toEqual([
      { file: "src/core/x.ts", name: "helpers.totalOf" },
      { file: "src/core/x.ts", name: "helpers.sumOf" },
    ]);
  });

  it("flags an anonymous default export (altitude review)", () => {
    expect(scanner.functionsIn("src/core/x.ts", "export default (v: number[]) => v.length;")).toEqual([
      { file: "src/core/x.ts", name: "default" },
    ]);
  });
});
