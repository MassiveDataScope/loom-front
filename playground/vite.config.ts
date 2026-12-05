import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { LocalStoragePreferenceStore } from "../src/ui/preference-store.js";
import { ThemePreference } from "../src/ui/theme-preference.js";

/** Inlines the library's own theme bootstrap, so the page never carries a hand copy of it. */
function themeBootstrap(): Plugin {
  const snippet = new ThemePreference(new LocalStoragePreferenceStore()).bootstrapSnippet() ?? "";
  return {
    name: "loom-theme-bootstrap",
    transformIndexHtml: () => [{ tag: "script", children: snippet, injectTo: "head-prepend" }],
  };
}

/** The playground renders the library straight from src/, so e2e and visual checks see the real pieces. */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), themeBootstrap()],
  server: { port: 5174, strictPort: true },
});
