import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import packageJson from "./package.json" with { type: "json" };

const LAYERS = [
  "core",
  "http",
  "data",
  "live",
  "session",
  "arrow",
  "react",
  "ui",
  "grid",
  "charts",
  "query",
  "testing",
  "testing/vitest",
] as const;
const SOURCE = resolve(import.meta.dirname, "src");
const OUTPUT = resolve(import.meta.dirname, "dist");

const EXTERNAL_PACKAGES = [...Object.keys(packageJson.dependencies), ...Object.keys(packageJson.peerDependencies)];

/** Tokens ship as their own file so a consumer can override them before or after the components' styles. */
const copyTokens: Plugin = {
  name: "loom-front:copy-tokens",
  apply: "build",
  closeBundle() {
    const tokens = resolve(SOURCE, "ui/tokens.css");
    if (!existsSync(tokens)) return;
    mkdirSync(OUTPUT, { recursive: true });
    copyFileSync(tokens, resolve(OUTPUT, "tokens.css"));
  },
};

export default defineConfig({
  plugins: [react(), copyTokens],
  build: {
    outDir: OUTPUT,
    emptyOutDir: true,
    lib: {
      entry: Object.fromEntries(LAYERS.map((layer) => [layer, resolve(SOURCE, layer, "index.ts")])),
      formats: ["es"],
      cssFileName: "styles",
    },
    rollupOptions: {
      // Every dependency and peer stays external, subpaths included (react/jsx-runtime, apache-arrow/...).
      external: (id) => EXTERNAL_PACKAGES.some((name) => id === name || id.startsWith(`${name}/`)),
    },
  },
});
