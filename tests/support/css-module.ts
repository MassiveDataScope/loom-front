import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const COMMENT = /\/\*[\s\S]*?\*\//g;
const REGEXP_SPECIALS = /[.*+?^${}()|[\]\\>]/g;

/** A stylesheet of the library, without its comments, read for the rules a style test pins. */
export class CssModule {
  private constructor(readonly text: string) {}

  /** @param path - From the repository root, such as `src/ui/Button.module.css`. */
  static read(path: string): CssModule {
    return new CssModule(readFileSync(join(ROOT, path), "utf8").replace(COMMENT, ""));
  }

  /**
   * The declarations of the first rule whose selector is exactly `selector`.
   *
   * @throws Error when no such rule exists, so a renamed selector fails the test instead of passing silently.
   */
  rule(selector: string): string {
    const escaped = selector.replace(REGEXP_SPECIALS, "\\$&");
    const match = new RegExp(`(^|})\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(this.text);
    if (match === null) throw new Error(`rule ${selector} not found`);
    return match[2] ?? "";
  }
}
