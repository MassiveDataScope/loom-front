import { join } from "node:path";
import { ESLint, type Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
// Without types: they are of files that exist, and these do not.
const eslint = new ESLint({ cwd: ROOT, overrideConfig: tseslint.configs.disableTypeChecked as Linter.Config });

const SECURITY_RULES = new Set([
  "no-eval",
  "no-implied-eval",
  "no-new-func",
  "no-restricted-syntax",
  "no-restricted-globals",
  "no-restricted-properties",
]);

async function securityFindings(file: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: join(ROOT, file) });
  return (result?.messages ?? [])
    .filter((message) => message.ruleId !== null && SECURITY_RULES.has(message.ruleId))
    .map((message) => `${message.ruleId}: ${message.message}`);
}

describe("security lint (constitution V)", () => {
  it.each([
    ["src/core/x.ts", "export const run = (code: string) => eval(code);"],
    ["src/core/x.ts", 'export const later = () => setTimeout("alert(1)", 0);'],
    ["src/core/x.ts", 'export const make = () => new Function("return 1");'],
    ["src/ui/X.tsx", "export const X = (html: string) => <div dangerouslySetInnerHTML={{ __html: html }} />;"],
    ["src/http/x.ts", 'export const keep = (token: string) => localStorage.setItem("t", token);'],
    ["src/http/x.ts", 'export const keep = (token: string) => sessionStorage.setItem("t", token);'],
    ["src/http/x.ts", 'export const keep = (token: string) => window.localStorage.setItem("t", token);'],
    ["src/core/x.ts", 'export const keep = (token: string) => globalThis.sessionStorage.setItem("t", token);'],
    ["src/http/loom-client.ts", "export const read = () => document.cookie;"],
    ["src/ui/preference-store.ts", "export const read = () => document.cookie;"],
    ["src/http/cookie-csrf-token-source.ts", 'export const keep = () => window.localStorage.getItem("t");'],
    ["src/http/x.ts", 'export const keep = () => indexedDB.open("tokens");'],
    ["src/ui/preference-store.ts", 'export const keep = () => caches.open("tokens");'],
    ["src/ui/x.ts", "export const show = (el: Element, html: string) => { el.innerHTML = html; };"],
    ["src/ui/x.ts", 'export const show = (el: Element, html: string) => el.insertAdjacentHTML("beforeend", html);'],
    ["src/ui/x.ts", "export const show = (html: string) => document.write(html);"],
    ["src/ui/x.ts", 'export const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");'],
  ])("rejects in %s: %s", async (file, code) => {
    expect(await securityFindings(file, code)).not.toEqual([]);
  });

  it.each([
    ["src/ui/preference-store.ts", 'export const read = () => localStorage.getItem("loom.theme");'],
    ["src/ui/preference-store.ts", 'export const read = () => window.localStorage.getItem("loom.theme");'],
    ["src/http/cookie-csrf-token-source.ts", "export const read = () => document.cookie;"],
    ["tests/unit/x.test.ts", 'export const read = () => localStorage.getItem("anything");'],
  ])("allows the adapter that owns it in %s: %s", async (file, code) => {
    expect(await securityFindings(file, code)).toEqual([]);
  });
});
