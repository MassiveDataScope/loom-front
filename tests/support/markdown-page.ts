import { parse } from "yaml";

/** One Markdown file: its front matter, the anchors its headings get on GitHub, its links and its marked examples. */
export class MarkdownPage {
  constructor(
    readonly path: string,
    private readonly text: string,
  ) {}

  /** The keys of the YAML front matter; empty without one. */
  header(): Readonly<Record<string, unknown>> {
    const [, yaml = ""] = /^---\n([\s\S]*?)\n---\n/.exec(this.text) ?? [];
    return (parse(yaml) ?? {}) as Readonly<Record<string, unknown>>;
  }

  /** What is written as inline code, without its backticks. */
  codeSpans(): string[] {
    return Array.from(this.prose().matchAll(/`+([^`]*)`+/g), ([, span = ""]) => span);
  }

  /** The entry points of `packageName` it imports or writes, code blocks included, without their `./`. */
  entriesOf(packageName: string): string[] {
    const written = this.text.matchAll(new RegExp(`(?<!node_modules/)${packageName}/([\\w./-]*\\w)`, "g"));
    return Array.from(written, ([, entry = ""]) => entry);
  }

  /** Each heading's anchor, in order: GitHub drops signs, joins with hyphens and numbers the repeated ones. */
  anchors(): ReadonlySet<string> {
    const anchors = new Set<string>();
    for (const [, title = ""] of this.prose().matchAll(/^ {0,3}#{1,6}[ \t]+(.*?)[ \t#]*$/gm)) {
      const slug = title
        .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
        .replaceAll(" ", "-");
      let anchor = slug;
      for (let repeat = 1; anchors.has(anchor); repeat++) anchor = `${slug}-${repeat}`;
      anchors.add(anchor);
    }
    return anchors;
  }

  /** Every link target outside code. */
  links(): string[] {
    const written = this.prose().replace(/`+[^`]*`+/g, "");
    return Array.from(written.matchAll(/\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g), ([, target = ""]) => target);
  }

  /** How many times the example's marker is opened. */
  markers(name: string): number {
    return this.text.split(`<!-- ${name}:start -->`).length - 1;
  }

  /** Whether the name is written as code, inline or fenced: the same word in a sentence does not count. */
  mentionsInCode(name: string): boolean {
    const code = this.text.match(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$/gm) ?? [];
    const inline = this.prose().match(/`+[^`]*`+/g) ?? [];
    return new RegExp(`\\b${name}\\b`).test([...code, ...inline].join("\n"));
  }

  /** The code between the example's markers, if it is there as one fenced block. */
  block(name: string): string | undefined {
    const marked = new RegExp(`<!-- ${name}:start -->\\s*\`\`\`tsx?\\n([\\s\\S]*?)\`\`\`\\s*<!-- ${name}:end -->`);
    return marked.exec(this.text)?.[1];
  }

  /** The first two cells of each row of the table between a list's markers, without backticks. */
  listed(name: string): (readonly [string, string])[] | undefined {
    const marked = new RegExp(`<!-- ${name}:start -->([\\s\\S]*?)<!-- ${name}:end -->`).exec(this.text)?.[1];
    const [, , ...rows] = marked?.trim().split("\n") ?? [];
    return marked === undefined
      ? undefined
      : rows.map((row) => {
          const [, key = "", text = ""] = row.split("|").map((cell) => cell.trim().replace(/^`|`$/g, ""));
          return [key, text] as const;
        });
  }

  /** The text without its fenced blocks, where a `#` or a bracket is only code. */
  private prose(): string {
    return this.text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$/gm, "");
  }
}
