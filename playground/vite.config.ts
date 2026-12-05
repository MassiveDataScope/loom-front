import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** The playground renders the library straight from src/, so e2e and visual checks see the real pieces. */
export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  server: { port: 5174, strictPort: true },
});
