import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { MarkdownPage } from "./markdown-page";

/** How a page links to a file of the repository when it is also read outside it, as the README is on npm. */
const REPOSITORY_FILE = "https://github.com/MassiveDataScope/loom-front/blob/master/";
const ROOT = join(import.meta.dirname, "..", "..");

interface Target {
  readonly file: string;
  readonly anchor: string | undefined;
}

/** The README, the guides in `docs/`, the agent skills in `skills/` and `CONTRIBUTING.md` of a repository. */
export class Documentation {
  constructor(private readonly root: string) {}

  static ofRepository(): Documentation {
    return new Documentation(ROOT);
  }

  /** The guides, without the index, as paths from the root. */
  guides(): string[] {
    return this.docs().filter((path) => path !== "docs/README.md");
  }

  /** The names that no guide writes as code. */
  undocumented(names: readonly string[]): string[] {
    const guides = this.guides().map((path) => this.page(path));
    return names.filter((name) => !guides.some((guide) => guide.mentionsInCode(name)));
  }

  /** The code of the example `name`, which must be in exactly one place of the README and `docs/`. */
  example(name: string): string {
    return this.marked(name, "one fenced block", (page) => page.block(name));
  }

  /** The rows of the table marked `name`, which must be in exactly one place of the README and `docs/`. */
  listed(name: string): (readonly [string, string])[] {
    return this.marked(name, "one table", (page) => page.listed(name));
  }

  /** `page -> link` for every link to a file or an anchor that does not exist. */
  brokenLinks(): string[] {
    const paths = ["README.md", ...this.docs(), ...this.skills(), "CONTRIBUTING.md"];
    return this.linksWhere(paths, (from, link) => !this.arrives(from, link));
  }

  /**
   * `page -> link` for every relative link of a guide or a skill to a file that is not published.
   *
   * @param published - Files and folders of the package, as paths from the root.
   */
  linksLeaving(published: readonly string[]): string[] {
    return this.linksWhere([...this.docs(), ...this.skills()], (from, link) => {
      if (this.isAbsolute(link)) return false;
      const file = this.target(from, link)?.file ?? "";
      return !published.some((entry) => file === entry || file.startsWith(`${entry}/`) || entry.startsWith(`${file}/`));
    });
  }

  /** The entry points a page writes that are not among the keys of `exports`. */
  unknownEntries(path: string, packageName: string, exports: readonly string[]): string[] {
    return this.page(path)
      .entriesOf(packageName)
      .filter((entry) => !exports.includes(`./${entry}`));
  }

  /**
   * The files and folders of the package a page writes as inline code, as paths from the package's root,
   * whether or not it writes them under `node_modules/`. Patterns with `*` and commands are not paths.
   */
  citedPaths(path: string, packageName: string): string[] {
    const installed = `node_modules/${packageName}/`;
    const paths = this.page(path)
      .codeSpans()
      .filter((span) => /^[\w@./-]+$/.test(span) && !span.startsWith("@"))
      .map((span) => span.replace(installed, "").replace(/\/$/, ""))
      .filter((span) => span.includes("/") || /\.(md|json)$/.test(span));
    return [...new Set(paths)];
  }

  /**
   * Every Markdown file a reader of `start` gets to inside the installed package: by the paths it names and then by
   * relative links. An absolute link leaves the installed copy, so it is not followed.
   */
  reachedFrom(start: string, packageName: string): ReadonlySet<string> {
    const reached = new Set<string>();
    const pending = [start, ...this.citedPaths(start, packageName)];
    for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
      if (reached.has(path) || !path.endsWith(".md") || !this.has(path)) continue;
      reached.add(path);
      pending.push(...this.linkedFrom(path, (link) => !this.isAbsolute(link)));
    }
    return reached;
  }

  /** The files a page links to, as paths from the root. */
  linkedFrom(path: string, isFollowed: (link: string) => boolean = () => true): ReadonlySet<string> {
    const links = this.has(path) ? this.page(path).links().filter(isFollowed) : [];
    return new Set(links.flatMap((link) => this.target(path, link)?.file ?? []));
  }

  private docs(): string[] {
    if (!this.has("docs")) return [];
    const names = readdirSync(join(this.root, "docs")).filter((name) => name.endsWith(".md"));
    return names.sort().map((name) => `docs/${name}`);
  }

  private skills(): string[] {
    if (!this.has("skills")) return [];
    const names = readdirSync(join(this.root, "skills"), { recursive: true, encoding: "utf8" });
    return names
      .filter((name) => name.endsWith(".md"))
      .sort()
      .map((name) => `skills/${name}`);
  }

  private marked<Found>(name: string, shape: string, read: (page: MarkdownPage) => Found | undefined): Found {
    const pages = ["README.md", ...this.docs()].map((path) => this.page(path));
    const places = pages.reduce((total, page) => total + page.markers(name), 0);
    const holder = pages.find((page) => page.markers(name) > 0);
    const found = holder && read(holder);
    if (places !== 1 || found === undefined) {
      throw new Error(`The example "${name}" is in ${places} places; it must be ${shape} in one of them`);
    }
    return found;
  }

  private linksWhere(paths: readonly string[], isReported: (from: string, link: string) => boolean): string[] {
    return paths
      .filter((path) => this.has(path))
      .flatMap((path) =>
        this.page(path)
          .links()
          .filter((link) => isReported(path, link))
          .map((link) => `${path} -> ${link}`),
      );
  }

  private has(path: string): boolean {
    return existsSync(join(this.root, path));
  }

  private page(path: string): MarkdownPage {
    return new MarkdownPage(path, readFileSync(join(this.root, path), "utf8"));
  }

  private isAbsolute(link: string): boolean {
    return /^[a-z][a-z0-9+.-]*:/i.test(link);
  }

  /** `undefined` for a link that leaves the repository, which is not checked. */
  private target(from: string, link: string): Target | undefined {
    const isInRepository = link.startsWith(REPOSITORY_FILE);
    if (!isInRepository && this.isAbsolute(link)) return undefined;
    const [file = "", anchor] = link.replace(REPOSITORY_FILE, "").split("#");
    if (isInRepository) return { file, anchor };
    return { file: file === "" ? from : posix.join(dirname(from), file), anchor };
  }

  private arrives(from: string, link: string): boolean {
    const target = this.target(from, link);
    if (!target) return true;
    if (!this.has(target.file)) return false;
    return target.anchor === undefined || this.page(target.file).anchors().has(decodeURIComponent(target.anchor));
  }
}
