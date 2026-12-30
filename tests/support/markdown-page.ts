/** One Markdown file: the anchors its headings get on GitHub, its links and its marked examples. */
export class MarkdownPage {
  constructor(
    readonly path: string,
    private readonly text: string,
  ) {}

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

  /** The text without its fenced blocks, where a `#` or a bracket is only code. */
  private prose(): string {
    return this.text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1[ \t]*$/gm, "");
  }
}
