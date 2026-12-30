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

/** The README, the guides in `docs/` and `CONTRIBUTING.md` of a repository. */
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
    const pages = ["README.md", ...this.docs()].map((path) => this.page(path));
    const places = pages.reduce((total, page) => total + page.markers(name), 0);
    const code = pages.find((page) => page.markers(name) > 0)?.block(name);
    if (places !== 1 || code === undefined) {
      throw new Error(`The example "${name}" is in ${places} places; it must be one fenced block in one of them`);
    }
    return code;
  }

  /** `page -> link` for every link to a file or an anchor that does not exist. */
  brokenLinks(): string[] {
    const paths = ["README.md", ...this.docs(), "CONTRIBUTING.md"].filter((path) => this.has(path));
    return paths.flatMap((path) =>
      this.page(path)
        .links()
        .filter((link) => !this.arrives(path, link))
        .map((link) => `${path} -> ${link}`),
    );
  }

  /** The files a page links to, as paths from the root. */
  linkedFrom(path: string): ReadonlySet<string> {
    const links = this.has(path) ? this.page(path).links() : [];
    return new Set(links.flatMap((link) => this.target(path, link)?.file ?? []));
  }

  private docs(): string[] {
    if (!this.has("docs")) return [];
    const names = readdirSync(join(this.root, "docs")).filter((name) => name.endsWith(".md"));
    return names.sort().map((name) => `docs/${name}`);
  }

  private has(path: string): boolean {
    return existsSync(join(this.root, path));
  }

  private page(path: string): MarkdownPage {
    return new MarkdownPage(path, readFileSync(join(this.root, path), "utf8"));
  }

  /** `undefined` for a link that leaves the repository, which is not checked. */
  private target(from: string, link: string): Target | undefined {
    const isInRepository = link.startsWith(REPOSITORY_FILE);
    if (!isInRepository && /^[a-z][a-z0-9+.-]*:/i.test(link)) return undefined;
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
