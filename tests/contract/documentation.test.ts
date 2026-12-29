import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { Documentation } from "../support/documentation";
import { MarkdownPage } from "../support/markdown-page";
import { ScratchRepositories } from "../support/scratch-repositories";

const ROOT = join(import.meta.dirname, "..", "..");
const BLOB = "https://github.com/MassiveDataScope/loom-front/blob/master/";
const documentation = Documentation.ofRepository();
const scratch = new ScratchRepositories();
const MARKED = "<!-- one:start -->\n\n```ts\nconst a = 1;\n```\n\n<!-- one:end -->\n";

afterAll(() => scratch.remove());

describe("the anchors of a page, as GitHub makes them", () => {
  it("drops punctuation, keeps accents and code, and numbers repeated titles", () => {
    const page = new MarkdownPage(
      "page.md",
      [
        "# Menus, panels, tips and copying",
        "## What `LoomClient` guarantees",
        "## Sesión: ¿qué pasa?",
        "## BFF mode (recommended)",
        "## Styles, theme_and-branding",
        "## [Linked](other.md) title",
        "## Again",
        "## Again",
        "```sh",
        "# not a heading",
        "```",
      ].join("\n"),
    );

    expect([...page.anchors()]).toEqual([
      "menus-panels-tips-and-copying",
      "what-loomclient-guarantees",
      "sesión-qué-pasa",
      "bff-mode-recommended",
      "styles-theme_and-branding",
      "linked-title",
      "again",
      "again-1",
    ]);
  });
});

describe("the links of the documentation", () => {
  it("tell a missing file and a missing anchor apart from the ones that exist", () => {
    const broken = scratch
      .documentation({
        "README.md": [
          "# Top",
          "[ok](docs/a.md#part) [ok](#top) [out](https://example.com/x#y) `[code](nowhere.md)`",
          "[no file](docs/b.md) [no anchor](docs/a.md#gone) [no own](#gone)",
          "[no signs](docs/d_(v2).md)",
          `[no blob](${BLOB}docs/c.md)`,
        ].join("\n"),
        "docs/a.md": "# A\n\n## Part\n",
        "CONTRIBUTING.md": "[back](README.md#top)\n",
      })
      .brokenLinks();

    expect(broken).toEqual([
      "README.md -> docs/b.md",
      "README.md -> docs/a.md#gone",
      "README.md -> #gone",
      "README.md -> docs/d_(v2).md",
      `README.md -> ${BLOB}docs/c.md`,
    ]);
  });

  it("all arrive somewhere", () => {
    expect(documentation.brokenLinks()).toEqual([]);
  });
});

describe("the block of a documented example", () => {
  it("is found in whichever page holds it", () => {
    const found = scratch.documentation({ "README.md": "# R\n", "docs/a.md": MARKED });

    expect(found.example("one")).toBe("const a = 1;\n");
  });

  it("fails when no page holds it", () => {
    expect(() => scratch.documentation({ "README.md": "# R\n" }).example("one")).toThrow('"one" is in 0 places');
  });

  it.each([
    ["two pages", { "README.md": MARKED, "docs/a.md": MARKED }],
    ["one page", { "README.md": "# R\n", "docs/a.md": MARKED + MARKED }],
  ])("fails when it is twice, in %s", (_where, files) => {
    expect(() => scratch.documentation(files).example("one")).toThrow('"one" is in 2 places');
  });
});

describe("the README and the guides", () => {
  const guides = documentation.guides();
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");

  it("keeps the README short", () => {
    expect(readme.trimEnd().split("\n").length).toBeLessThanOrEqual(250);
  });

  it("names every entry point of the package in the README", () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { exports: object };
    const entryPoints = Object.keys(manifest.exports)
      .filter((key) => key !== "./package.json")
      .map((key) => key.slice("./".length));

    expect(entryPoints.filter((name) => !readme.includes(`\`${name}\``))).toEqual([]);
  });

  it.each(["README.md", "docs/README.md"])("lists every guide in %s", (index) => {
    expect(guides).not.toEqual([]);
    expect(guides.filter((guide) => !documentation.linkedFrom(index).has(guide))).toEqual([]);
  });
});
