import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

/** A relative import of a sibling layer: `../http`, `../../arrow/stream-reader`. Never a package name. */
const layer = (...names) => `^(\\.{1,2}/)+(${names.join("|")})(/.*)?$`;
const pkg = (...names) => `^(${names.join("|")})(/.*)?$`;

const PRODUCTS = [
  { regex: pkg("@periplo/[^/]+", "periplo-web"), message: "loom-front never imports a product." },
  { group: ["**/apps/**"], message: "loom-front never imports a product application." },
  {
    regex: pkg("@massivedatascope/loom-front"),
    message: "Inside the library, import layers by relative path so the boundary rules apply.",
  },
];

const escaped = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Any package specifier outside `allowed` (relative imports are the layers' business, below). */
const packageOutside = (...allowed) =>
  allowed.length === 0 ? "^(?![./])" : `^(?![./])(?!(${allowed.map(escaped).join("|")})(/|$))`;

/**
 * What each layer MAY import (constitution IV; contracts/public-api.md); everything else is refused, so a new
 * dependency or layer has to be declared here first. `types*` are allowed only as `import type`.
 */
const LAYERS = {
  core: { packages: [], layers: [] },
  http: { packages: ["openapi-fetch"], layers: ["core"] },
  arrow: { packages: ["apache-arrow"], layers: ["core"] },
  react: { packages: ["react"], typePackages: ["apache-arrow"], layers: ["core"], typeLayers: ["arrow"] },
  ui: { packages: ["react"], typeLayers: ["core"] },
  grid: { packages: ["react", "@tanstack/react-virtual"], layers: ["ui"], typeLayers: ["core", "arrow"] },
};

/** The `no-restricted-imports` patterns that refuse everything `LAYERS[name]` does not allow. */
function patternsFor(name) {
  const { packages = [], typePackages = [], layers = [], typeLayers = [] } = LAYERS[name];
  const refusedLayers = Object.keys(LAYERS).filter((other) => other !== name && !layers.includes(other) && !typeLayers.includes(other));
  const allowedPackages = [...packages, ...typePackages].join(", ") || "no package";
  return [
    { regex: packageOutside(...packages, ...typePackages), message: `${name} may import only ${allowedPackages}.` },
    ...(typePackages.length > 0
      ? [{ regex: pkg(...typePackages), allowTypeImports: true, message: `${name} may only import types from ${typePackages.join(", ")}.` }]
      : []),
    ...(refusedLayers.length > 0 ? [{ regex: layer(...refusedLayers), message: `${name} may not import ${refusedLayers.join(", ")}.` }] : []),
    ...(typeLayers.length > 0
      ? [{ regex: layer(...typeLayers), allowTypeImports: true, message: `${name} may only import types from ${typeLayers.join(", ")}.` }]
      : []),
  ];
}

const LAYER_RULES = [
  ...Object.keys(LAYERS).map((name) => ({ files: [`src/${name}/**`], patterns: patternsFor(name) })),
  { files: ["tests/**", "playground/**"], patterns: [] },
];

/** Persistent browser storage: credentials must never land there (constitution V, FR-024). */
const STORAGE_GLOBALS = ["localStorage", "sessionStorage"].map((name) => ({
  name,
  message: "Only ui/preference-store.ts may touch browser storage; credentials never go there.",
}));
const STORAGE_PROPERTIES = ["window", "globalThis", "self"].flatMap((object) =>
  ["localStorage", "sessionStorage"].map((property) => ({
    object,
    property,
    message: "Only ui/preference-store.ts may touch browser storage; credentials never go there.",
  })),
);
const COOKIE_PROPERTY = {
  object: "document",
  property: "cookie",
  message: "Only http/cookie-csrf-token-source.ts may read cookies.",
};

const PREFERENCE_STORE = "src/ui/preference-store.ts";
const COOKIE_CSRF_SOURCE = "src/http/cookie-csrf-token-source.ts";

/** Constitution V: strict CSP, no dynamic code or HTML, storage and cookies only behind their adapters. */
const SECURITY_RULES = [
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "No HTML from data: React escapes text, keep it that way (strict CSP).",
        },
      ],
      "no-restricted-globals": ["error", ...STORAGE_GLOBALS],
      "no-restricted-properties": ["error", ...STORAGE_PROPERTIES, COOKIE_PROPERTY],
    },
  },
  {
    files: [PREFERENCE_STORE],
    rules: {
      "no-restricted-globals": "off",
      "no-restricted-properties": ["error", COOKIE_PROPERTY],
    },
  },
  {
    files: [COOKIE_CSRF_SOURCE],
    rules: { "no-restricted-properties": ["error", ...STORAGE_PROPERTIES] },
  },
];

export default tseslint.config(
  { ignores: ["dist", "coverage", "node_modules", "playwright-report", "test-results"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  ...LAYER_RULES.map(({ files, patterns }) => ({
    files,
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [...patterns, ...PRODUCTS] }],
    },
  })),
  ...SECURITY_RULES,
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.{ts,tsx}", "playground/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
);
