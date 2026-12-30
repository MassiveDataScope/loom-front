import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALLOWED_LOOSE_FUNCTIONS } from "./loose-functions";
import { ALLOWED_ONE_STATIC_CLASSES, LibrarySources, OneStaticClassRule, PureParameterRule } from "./owner-rules";

const ROOT = join(import.meta.dirname, "..", "..");
const sources = new LibrarySources(ROOT).read();

describe("pure functions work on data the project does not own (constitution III)", () => {
  const rule = new PureParameterRule(ROOT, ALLOWED_LOOSE_FUNCTIONS);

  it("no pure function of src/ takes a type of the project", () => {
    const violations = sources.flatMap(({ file, text }) => rule.violationsIn(file, text));
    expect(violations, "make each a method of the type it takes, or of a collaborator").toEqual([]);
  });

  const flagged = (...lines: string[]) =>
    new PureParameterRule(ROOT, [{ file: "src/core/x.ts", name: "textOf", motive: "pure", why: "a case" }])
      .violationsIn("src/core/x.ts", lines.join("\n"))
      .map(({ types }) => types);

  it.each([
    ["an imported type", 'import type { Failure } from "./failure.js";', "(failure: Failure)"],
    ["an array of one", 'import type { Failure } from "../failure.js";', "(failures: readonly Failure[])"],
    ["a union with one", 'import type { Failure } from "./failure.js";', "(failure: Failure | null)"],
    ["one under Readonly", 'import type { Failure } from "./failure.js";', "(failure: Readonly<Failure>)"],
    ["a destructured one", 'import type { Failure } from "./failure.js";', "({ kind }: Failure)"],
    ["a type written in place", 'import type { Failure } from "./failure.js";', "({ failure }: { failure: Failure })"],
    ["an interface of its file", "interface Failure { kind: string }", "(one: Failure, other: string)"],
    ["a class of its file", "class Failure {}", "(failure: Failure)"],
  ])("flags %s", (_case, declaration, parameters) => {
    expect(flagged(declaration, `function textOf${parameters} { return ""; }`)).toEqual(["Failure"]);
  });

  it.each([
    ["primitives", "", "(text: string, limit: number)"],
    ["a third-party type", 'import type { QueryState } from "@tanstack/react-query";', "(state: QueryState)"],
    [
      "a project type that is only the argument of a third-party one",
      'import type { QueryState } from "@tanstack/react-query";\nimport type { ApiError } from "./error.js";',
      "(state: QueryState<ApiError>)",
    ],
  ])("accepts %s", (_case, declaration, parameters) => {
    expect(flagged(declaration, `function textOf${parameters} { return ""; }`)).toEqual([]);
  });

  it("leaves a function with another motive to that motive", () => {
    const composing = new PureParameterRule(ROOT, [
      { file: "src/core/x.ts", name: "join", motive: "composition", why: "a case" },
    ]);
    const text = 'import type { Failure } from "./failure.js";\nfunction join(failure: Failure) {}';
    expect(composing.violationsIn("src/core/x.ts", text)).toEqual([]);
  });
});

describe("a class of one static method is registered (constitution III)", () => {
  const rule = new OneStaticClassRule(ALLOWED_ONE_STATIC_CLASSES);
  const wrappers = sources.flatMap(({ file, text }) => rule.wrappersIn(file, text));

  it("every one in src/ is registered with its motive", () => {
    const violations = rule.violationsIn(wrappers).map(({ file, name }) => `${file}: ${name}`);
    expect(violations, "give these the data they work on, or register them with a motive").toEqual([]);
  });

  it("every registered class still exists as one", () => {
    expect(rule.staleEntriesFor(wrappers)).toEqual([]);
  });

  const found = (body: string) => rule.wrappersIn("src/core/x.ts", body).map(({ name }) => name);

  it.each([
    ["one static method", "export class Drawing { static of() {} }"],
    ["with private statics beside it", "class Drawing { static of() {} private static ends() {} static #one() {} }"],
    ["a static arrow with constants", "class Drawing { static readonly SIZE = 1; static of = () => 1; }"],
  ])("flags %s", (_case, body) => {
    expect(found(body)).toEqual(["Drawing"]);
  });

  it.each([
    ["a constructor", "class Drawing { constructor() {} static of() {} }"],
    ["an instance method", "class Drawing { text() {} static of() {} }"],
    ["a field", "class Drawing { readonly size = 1; static of() {} }"],
    ["two static methods", "class Drawing { static of() {} static from() {} }"],
    ["a base class", "class Drawing extends Error { static of() {} }"],
  ])("accepts a class with %s", (_case, body) => {
    expect(found(body)).toEqual([]);
  });

  it("fails on an entry whose class is gone", () => {
    const stale = new OneStaticClassRule([{ file: "src/core/x.ts", name: "Gone", motive: "pure", why: "a case" }]);
    expect(stale.staleEntriesFor([]).map(({ name }) => name)).toEqual(["Gone"]);
  });
});
