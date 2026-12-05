import { readdirSync } from "node:fs";
import { join } from "node:path";

/** A directory of the repository, walked for the files a structural test checks. */
export class SourceTree {
  constructor(private readonly root: string) {}

  /** Every file below the root whose name `matches` accepts, as absolute paths. */
  files(matches: (name: string) => boolean): string[] {
    return this.filesUnder(this.root, matches);
  }

  private filesUnder(directory: string, matches: (name: string) => boolean): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) return this.filesUnder(path, matches);
      return matches(entry.name) ? [path] : [];
    });
  }
}
