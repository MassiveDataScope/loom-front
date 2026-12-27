import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { build } from "vite";

const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
].join("; ");
const TYPES: Readonly<Record<string, string>> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
};

/** A page built for production and served under a strict content security policy, with Trusted Types required. */
export class StrictSite {
  private constructor(
    private readonly directory: string,
    private readonly server: Server,
    readonly url: string,
  ) {}

  /** @param root - The folder holding the page's `index.html`. */
  static async start(root: string): Promise<StrictSite> {
    const directory = await mkdtemp(join(tmpdir(), "strict-site-"));
    await build({
      configFile: false,
      root: resolve(root),
      plugins: [react()],
      logLevel: "error",
      build: { outDir: directory, emptyOutDir: true },
    });
    const server = createServer((request, response) => {
      const path = request.url === "/" ? "/index.html" : (request.url ?? "");
      readFile(join(directory, path)).then(
        (body) => {
          response.writeHead(200, {
            "content-type": TYPES[extname(path)] ?? "application/octet-stream",
            "content-security-policy": POLICY,
          });
          response.end(body);
        },
        () => response.writeHead(404).end(),
      );
    });
    await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return new StrictSite(directory, server, `http://127.0.0.1:${port}/`);
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((closed) => this.server.close(closed));
    await rm(this.directory, { recursive: true, force: true });
  }
}
