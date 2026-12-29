import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Documentation } from "./documentation";

/** Throwaway repositories holding only the given pages, to see what the documentation checks say about them. */
export class ScratchRepositories {
  private readonly roots: string[] = [];

  documentation(files: Readonly<Record<string, string>>): Documentation {
    const root = mkdtempSync(join(tmpdir(), "loom-docs-"));
    this.roots.push(root);
    mkdirSync(join(root, "docs"));
    for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
    return new Documentation(root);
  }

  remove(): void {
    for (const root of this.roots.splice(0)) rmSync(root, { recursive: true, force: true });
  }
}
