import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import * as charts from "../../src/charts";
import * as grid from "../../src/grid";
import * as query from "../../src/query";
import * as ui from "../../src/ui";
import { Documentation } from "../support/documentation";
import { LabelList } from "../support/label-list";
import { MarkdownPage } from "../support/markdown-page";
import { ScratchRepositories } from "../support/scratch-repositories";

const ROOT = join(import.meta.dirname, "..", "..");
const PACKAGE = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
  name: string;
  files: string[];
  exports: object;
};
/** What npm packs: `files`, and the three it always adds. */
const PUBLISHED = [...PACKAGE.files, "README.md", "LICENSE", "package.json"];
const SKILL = "skills/loom-front/SKILL.md";
const SKILL_BUDGET_BYTES = 8 * 1024;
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
    const entryPoints = Object.keys(PACKAGE.exports)
      .filter((key) => key !== "./package.json")
      .map((key) => key.slice("./".length));

    expect(entryPoints.filter((name) => !readme.includes(`\`${name}\``))).toEqual([]);
  });

  it.each(["README.md", "docs/README.md"])("lists every guide in %s", (index) => {
    expect(guides).not.toEqual([]);
    expect(guides.filter((guide) => !documentation.linkedFrom(index).has(guide))).toEqual([]);
  });
});

describe("the pieces of ui", () => {
  it("are missed by a guide that only says their name in a sentence", () => {
    const guides = scratch.documentation({
      "docs/a.md": "# A panel\n\nThe Panel and `ConfirmDialog`.\n\n```tsx\n<Tabs />\n```\n",
      "docs/README.md": "`Icon`\n",
    });

    expect(guides.undocumented(["Panel", "Dialog", "ConfirmDialog", "Tabs", "Icon"])).toEqual([
      "Panel",
      "Dialog",
      "Icon",
    ]);
  });

  it("are each written in a guide", () => {
    // Every component and class is a function; the constants are not.
    const pieces = Object.entries(ui).flatMap(([name, value]) => (typeof value === "function" ? [name] : []));

    expect(pieces).toEqual(expect.arrayContaining(["Button", "ColumnType", "ThemePreference"]));
    expect(documentation.undocumented(pieces)).toEqual([]);
  });
});

describe("the words the guides list", () => {
  const exported = Object.entries({ ...ui, ...grid, ...charts, ...query }).filter(([name]) =>
    /^DEFAULT_\w+_LABELS$/.test(name),
  );

  it("are read from the lists the package exports", () => {
    expect(exported.map(([name]) => name)).toEqual(
      expect.arrayContaining(["DEFAULT_CHART_LABELS", "DEFAULT_FORM_LABELS", "DEFAULT_QUERY_LABELS"]),
    );
  });

  it.each(exported)("are each key and default of %s, in one guide", (name, labels) => {
    expect(documentation.listed(name)).toEqual(new LabelList(labels as object).rows);
  });
});

describe("the links of what the package ships", () => {
  it("are caught when they leave the package", () => {
    const pages = scratch.documentation({
      "docs/a.md": "[in](b.md#x) [up](../README.md) [out](../CONTRIBUTING.md) [beyond](../../x.md) [#](#top)\n",
      "docs/b.md": `[absolute](${BLOB}CONTRIBUTING.md) [web](https://example.com)\n`,
      "skills/s/SKILL.md": "[guide](../../docs/a.md) [source](../../src/ui/index.ts)\n",
    });

    expect(pages.linksLeaving(["docs", "skills", "README.md"])).toEqual([
      "docs/a.md -> ../CONTRIBUTING.md",
      "docs/a.md -> ../../x.md",
      "skills/s/SKILL.md -> ../../src/ui/index.ts",
    ]);
  });

  it("all stay inside it", () => {
    expect(PUBLISHED).toEqual(expect.arrayContaining(["docs", "skills"]));
    expect(documentation.linksLeaving(PUBLISHED)).toEqual([]);
  });

  it("are all absolute in the README, which npm renders away from its files", () => {
    const relative = new MarkdownPage("README.md", readFileSync(join(ROOT, "README.md"), "utf8"))
      .links()
      .filter((link) => !link.startsWith("https://") && !link.startsWith("#"));

    expect(relative).toEqual([]);
  });
});

describe("the agent skill", () => {
  const skill = readFileSync(join(ROOT, SKILL), "utf8");
  const page = new MarkdownPage(SKILL, skill);

  it("says its name and when to use it", () => {
    const header = page.header();

    expect(header.name).toBe("loom-front");
    expect(header.description).toMatch(/\bUse (it )?when\b/);
    expect(String(header.description).length).toBeLessThanOrEqual(1024);
  });

  it("is under 8 KB", () => {
    expect(Buffer.byteLength(skill)).toBeLessThan(SKILL_BUDGET_BYTES);
  });

  it("is told apart when it names an entry point that does not exist", () => {
    const scratched = scratch.documentation({
      "skills/s/SKILL.md": [
        "Import `@massivedatascope/loom-front/ui` and `@massivedatascope/loom-front/forms`.",
        "```ts",
        'import "@massivedatascope/loom-front/theme.css";',
        "```",
        "Read `node_modules/@massivedatascope/loom-front/docs/a.md`.",
      ].join("\n"),
    });

    expect(scratched.unknownEntries("skills/s/SKILL.md", PACKAGE.name, ["./ui"])).toEqual(["forms", "theme.css"]);
  });

  it("names only entry points of the package", () => {
    expect(documentation.unknownEntries(SKILL, PACKAGE.name, Object.keys(PACKAGE.exports))).toEqual([]);
  });

  it("is told apart when it names a path that does not exist", () => {
    const scratched = scratch.documentation({
      "skills/s/SKILL.md":
        "`node_modules/@x/y/docs/a.md` `docs/gone.md` `dist/types/` `--nt-*` `dist/*.js` `npm run x`\n",
    });

    expect(scratched.citedPaths("skills/s/SKILL.md", "@x/y")).toEqual(["docs/a.md", "docs/gone.md", "dist/types"]);
  });

  it("names only paths that are published and, short of the build, exist", () => {
    const cited = documentation.citedPaths(SKILL, PACKAGE.name);

    expect(cited).toContain("docs/README.md");
    expect(cited.filter((path) => !PUBLISHED.some((entry) => path === entry || path.startsWith(`${entry}/`)))).toEqual(
      [],
    );
    expect(cited.filter((path) => !path.startsWith("dist/") && !existsSync(join(ROOT, path)))).toEqual([]);
  });

  it("does not count a guide that only an absolute link reaches", () => {
    const scratched = scratch.documentation({
      "skills/s/SKILL.md": "Read `docs/README.md`.\n",
      "docs/README.md": `[a](a.md) [b](${BLOB}docs/b.md)\n`,
      "docs/a.md": "# A\n",
      "docs/b.md": "# B\n",
    });

    expect([...scratched.reachedFrom("skills/s/SKILL.md", "@x/y")].sort()).toEqual([
      "docs/README.md",
      "docs/a.md",
      "skills/s/SKILL.md",
    ]);
  });

  it("leads to every guide, by the paths it names and the links that follow", () => {
    const reached = documentation.reachedFrom(SKILL, PACKAGE.name);

    expect(documentation.guides().filter((guide) => !reached.has(guide))).toEqual([]);
  });
});
