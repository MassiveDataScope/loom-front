import { execFile } from "node:child_process";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type IncomingMessage, type RequestListener, type Server, type ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import { tmpdir } from "node:os";
import { extname, join, relative, resolve, sep } from "node:path";
import { promisify } from "node:util";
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
/** A fake API beside the page: answers a request and says so, or leaves it to the static files. */
export type ApiHandler = (request: IncomingMessage, response: ServerResponse) => boolean;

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

  /**
   * @param root - The folder holding the page's `index.html`.
   * @param api - With it, the page may also connect to its own origin, where this answers.
   * @param options - `isSecure` serves it over HTTPS, for a page that keeps a `Secure` cookie: WebKit stores none
   * over plain HTTP, not even from this machine. The certificate is self-signed, so the test has to ignore that.
   */
  static async start(root: string, api?: ApiHandler, { isSecure = false } = {}): Promise<StrictSite> {
    const policy = api ? `${POLICY}; connect-src 'self'` : POLICY;
    const directory = await mkdtemp(join(tmpdir(), "strict-site-"));
    await build({
      configFile: false,
      root: resolve(root),
      plugins: [react()],
      logLevel: "error",
      build: { outDir: directory, emptyOutDir: true },
    });
    const files = await StrictSite.filesIn(directory);
    const answer: RequestListener = (request, response) => {
      if (api?.(request, response)) return;
      const path = request.url === "/" ? "/index.html" : (request.url ?? "");
      const body = files.get(path);
      if (!body) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        "content-type": TYPES[extname(path)] ?? "application/octet-stream",
        "content-security-policy": policy,
      });
      response.end(body);
    };
    const server = isSecure
      ? createSecureServer(await StrictSite.throwawayCertificate(), answer)
      : createServer(answer);
    await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    return new StrictSite(directory, server, `${isSecure ? "https" : "http"}://127.0.0.1:${port}/`);
  }

  /** A key and a self-signed certificate for this run alone, made by openssl so that none is kept in the repository. */
  private static async throwawayCertificate(): Promise<{ readonly key: Buffer; readonly cert: Buffer }> {
    const directory = await mkdtemp(join(tmpdir(), "certificate-"));
    const [key, cert] = [join(directory, "key.pem"), join(directory, "cert.pem")];
    try {
      const request = ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=127.0.0.1"];
      await promisify(execFile)("openssl", [...request, "-keyout", key, "-out", cert]);
      return { key: await readFile(key), cert: await readFile(cert) };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** Every file by its URL path, read beforehand so that no request ever names a path on disk. */
  private static async filesIn(directory: string): Promise<ReadonlyMap<string, Buffer>> {
    const entries = await readdir(directory, { recursive: true, withFileTypes: true });
    const paths = entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
    return new Map(
      await Promise.all(
        paths.map(async (path) => {
          const url = `/${relative(directory, path).split(sep).join("/")}`;
          return [url, await readFile(path)] as const;
        }),
      ),
    );
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((closed) => this.server.close(closed));
    await rm(this.directory, { recursive: true, force: true });
  }
}
