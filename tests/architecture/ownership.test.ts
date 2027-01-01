import { join, relative } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { SourceTree } from "../support/source-tree";
import { Ownership } from "./ownership";

const ROOT = join(import.meta.dirname, "..", "..");
const CASES = join(import.meta.dirname, "ownership-cases.ts");
const LIBRARY = new SourceTree(join(ROOT, "src")).files((name) => /(?<!\.d)\.tsx?$/.test(name));
const { config } = ts.readConfigFile(join(ROOT, "tsconfig.json"), ts.sys.readFile);
const { options } = ts.parseJsonConfigFileContent({ ...config, files: [], include: [] }, ts.sys, ROOT);
const ownership = new Ownership(ts.createProgram([...LIBRARY, CASES], options));

const inLibrary = (find: (file: string) => string[]) =>
  LIBRARY.flatMap((file) => find(file).map((name) => `${relative(ROOT, file)}: ${name}`));

describe("every piece of logic has one owner", () => {
  it("leaves no function of src/ outside the class it is given", () => {
    const misplaced = inLibrary((file) => ownership.misplacedFunctionsIn(file));
    expect(misplaced, "make each a method of that class, or of a collaborator").toEqual([]);
  });

  it("has no class in src/ that only holds functions", () => {
    const stateless = inLibrary((file) => ownership.statelessClassesIn(file));
    expect(stateless, "export its functions, or give it the data they work on").toEqual([]);
  });

  it("tells them from the functions and classes that are in their place", () => {
    expect(ownership.misplacedFunctionsIn(CASES)).toEqual(["ofOne", "ofMany", "ofAnOptional", "ofADestructured"]);
    expect(ownership.statelessClassesIn(CASES)).toEqual(["OneStatic", "ManyStatics", "WithAnEmptyConstructor"]);
  });
});
