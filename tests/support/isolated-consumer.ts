import { cpSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import ts from "typescript";

/**
 * A consumer in a directory of its own, holding the built package and only the peers it names: nothing else can be
 * resolved. Inside the repository it would reach every package of the parent `node_modules`.
 */
export class IsolatedConsumer {
  private readonly directory = realpathSync(mkdtempSync(join(tmpdir(), "loom-consumer-")));

  /** @param root - The repository, with `dist/` built. */
  constructor(root: string, name: string, peers: readonly string[]) {
    this.write("package.json", JSON.stringify({ type: "module" }));
    const installed = join(this.directory, "node_modules", name);
    mkdirSync(installed, { recursive: true });
    // Copied, not linked: a link would be followed back to the repository.
    cpSync(join(root, "package.json"), join(installed, "package.json"));
    cpSync(join(root, "dist"), join(installed, "dist"), { recursive: true });
    for (const peer of peers) {
      const link = join(this.directory, "node_modules", peer);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(join(root, "node_modules", peer), link, "dir");
    }
  }

  /** What the compiler says of this file, each with the file it is about. */
  diagnosticsOf(file: string, source: string, options: ts.CompilerOptions): string[] {
    this.write(file, source);
    // Links are not followed, or a peer would resolve its own dependencies in the repository.
    const program = ts.createProgram([join(this.directory, file)], { ...options, preserveSymlinks: true });
    return ts.getPreEmitDiagnostics(program).map((diagnostic) => {
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
      const about = diagnostic.file ? relative(this.directory, diagnostic.file.fileName) : "(options)";
      return `${about}: ${message}`;
    });
  }

  remove(): void {
    rmSync(this.directory, { recursive: true, force: true });
  }

  private write(file: string, text: string): void {
    writeFileSync(join(this.directory, file), text);
  }
}
