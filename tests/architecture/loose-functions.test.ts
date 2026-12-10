import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ALLOWED_LOOSE_FUNCTIONS,
  LOOSE_FUNCTION_MOTIVES,
  LooseFunctionRule,
  ModuleFunctionScanner,
} from "./loose-functions";

const ROOT = join(import.meta.dirname, "..", "..");
const scanner = new ModuleFunctionScanner(ROOT);
const rule = new LooseFunctionRule(ALLOWED_LOOSE_FUNCTIONS);

describe("module-level functions (constitution III)", () => {
  it("every one in src/, tests/ and playground/ has an owner, a framework role or a registered motive", () => {
    const violations = rule.violationsIn(scanner.scan()).map(({ file, name }) => `${file}: ${name}`);
    expect(violations, "give these an owner, or register them with a motive").toEqual([]);
  });

  it("every registered entry still exists", () => {
    expect(rule.staleEntriesFor(scanner.scan())).toEqual([]);
  });

  it("scans the tests and the playground, not only the library (senior review)", () => {
    const scopes = new Set(scanner.scan().map(({ file }) => file.split("/")[0]));
    expect([...scopes].sort()).toEqual(["playground", "src", "tests"]);
  });

  it("registers every exception with one of the constitution's motives", () => {
    for (const entry of ALLOWED_LOOSE_FUNCTIONS) expect(LOOSE_FUNCTION_MOTIVES).toContain(entry.motive);
  });

  it("flags a new loose function in a non-framework layer, naming file and function", () => {
    const found = scanner.functionsIn(
      "src/arrow/x.ts",
      "export function totalOf(values: number[]) { return values.length; }",
    );
    expect(rule.violationsIn(found)).toEqual([{ file: "src/arrow/x.ts", name: "totalOf" }]);
  });

  it("flags arrow functions assigned at module level too", () => {
    const found = scanner.functionsIn("src/core/x.ts", "export const totalOf = (values: number[]) => values.length;");
    expect(rule.violationsIn(found)).toEqual([{ file: "src/core/x.ts", name: "totalOf" }]);
  });

  it("accepts components and hooks only in the framework layers", () => {
    const inUi = scanner.functionsIn(
      "src/ui/x.tsx",
      "export function Badge() { return <b />; }\nexport function useBadge() { return useState(0); }",
    );
    expect(rule.violationsIn(inUi)).toEqual([]);

    const inHttp = scanner.functionsIn("src/http/x.tsx", "export function Badge() { return <b />; }");
    expect(rule.violationsIn(inHttp)).toEqual([{ file: "src/http/x.tsx", name: "Badge", role: "component" }]);
  });

  it("accepts a framework name only when the function plays the role: JSX for a component, a hook call for a hook (senior review)", () => {
    const pretenders = scanner.functionsIn(
      "src/ui/x.tsx",
      "export function Total(v: number[]) { return v.length; }\nexport function useTotal(v: number[]) { return v.length; }",
    );
    expect(rule.violationsIn(pretenders).map(({ name }) => name)).toEqual(["Total", "useTotal"]);

    const fixture = scanner.functionsIn("tests/unit/ui/x.test.tsx", "function Example() { return <Tabs />; }");
    expect(rule.violationsIn(fixture)).toEqual([]);
  });

  it("sees functions in object literals wrapped in as const, satisfies or parentheses, and nested ones (senior review)", () => {
    const found = scanner.functionsIn(
      "src/core/x.ts",
      [
        "export const a = { f: () => 1 } as const;",
        "export const b = { g() { return 1; } } satisfies object;",
        "export const c = ({ h: () => 1 });",
        "export const d = { inner: { k: () => 1 } };",
      ].join("\n"),
    );
    expect(found.map(({ name }) => name)).toEqual(["a.f", "b.g", "c.h", "d.inner.k"]);
  });

  it("treats src/testing as a library layer: its loose functions need a motive, components get no exemption", () => {
    const found = scanner.functionsIn(
      "src/testing/x.tsx",
      "export function describeXContract() {}\nexport function Fixture() { return <b />; }",
    );
    expect(rule.violationsIn(found).map(({ name }) => name)).toEqual(["describeXContract", "Fixture"]);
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
