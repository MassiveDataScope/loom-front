/** Why a file does not do. */
export type FileRefusal =
  | { readonly reason: "wrongType"; readonly file: File }
  | { readonly reason: "tooLarge"; readonly file: File; readonly maxBytes: number };

/** What a field asks of its files: the types of `accept`, read as HTML does, and a weight for each. */
export class FileRule {
  private readonly types: readonly string[];

  /**
   * @param accept - A comma-separated list of extensions (`.csv`), types (`text/csv`) and families (`image/*`).
   * @param maxBytes - The most one file may weigh.
   */
  constructor(
    accept = "",
    private readonly maxBytes?: number,
  ) {
    this.types = accept
      .split(",")
      .map((type) => type.trim().toLowerCase())
      .filter(Boolean);
  }

  /** The first file that does not do, and why; `undefined` when all of them do. */
  refusalOf(files: readonly File[]): FileRefusal | undefined {
    for (const file of files) {
      if (!this.hasAcceptedType(file)) return { reason: "wrongType", file };
      const { maxBytes } = this;
      if (maxBytes !== undefined && file.size > maxBytes) return { reason: "tooLarge", file, maxBytes };
    }
    return undefined;
  }

  private hasAcceptedType(file: File): boolean {
    if (this.types.length === 0) return true;
    const name = file.name.toLowerCase();
    const mime = file.type.toLowerCase();
    return this.types.some((type) => {
      if (type.startsWith(".")) return name.endsWith(type);
      return type.endsWith("/*") ? mime.startsWith(type.slice(0, -1)) : mime === type;
    });
  }
}
