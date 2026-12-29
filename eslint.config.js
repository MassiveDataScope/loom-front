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
  data: { packages: [], layers: ["core"] },
  live: { packages: [], layers: ["core"] },
  session: { packages: [], layers: ["core"] },
  arrow: { packages: ["apache-arrow"], layers: ["core", "data"] },
  react: { packages: ["react"], typePackages: ["apache-arrow"], layers: ["core"], typeLayers: ["arrow", "session"] },
  ui: { packages: ["react"], typeLayers: ["core"] },
  grid: { packages: ["react", "@tanstack/react-virtual"], layers: ["data", "ui"], typeLayers: ["core", "arrow"] },
  charts: { packages: ["react"], layers: ["data", "ui", "grid"], typeLayers: ["core"] },
  query: { packages: ["react", "@tanstack/react-query"], layers: ["core", "ui"], typeLayers: ["session"] },
  // Loaded only by tests: doubles that run anywhere, and the batteries a consumer runs under Vitest.
  testing: { packages: ["apache-arrow"], typeLayers: ["core", "arrow", "ui", "live", "session"] },
  "testing/vitest": {
    packages: ["vitest", "apache-arrow"],
    typeLayers: ["core", "data", "live", "session", "arrow", "ui", "testing"],
  },
};

/** The one folder that imports the drawing engine, so that no other file depends on it. */
const CHART_ENGINE = { folder: "charts/engine", package: "@tanstack/charts" };

/** The `no-restricted-imports` patterns that refuse everything `LAYERS[name]` does not allow. */
function patternsFor(name, extraPackages = []) {
  const { packages: own = [], typePackages = [], layers = [], typeLayers = [] } = LAYERS[name];
  const packages = [...own, ...extraPackages];
  const refusedLayers = Object.keys(LAYERS).filter(
    (other) => other !== name && !layers.includes(other) && !typeLayers.includes(other),
  );
  const allowedPackages = [...packages, ...typePackages].join(", ") || "no package";
  return [
    { regex: packageOutside(...packages, ...typePackages), message: `${name} may import only ${allowedPackages}.` },
    ...(typePackages.length > 0
      ? [
          {
            regex: pkg(...typePackages),
            allowTypeImports: true,
            message: `${name} may only import types from ${typePackages.join(", ")}.`,
          },
        ]
      : []),
    ...(refusedLayers.length > 0
      ? [{ regex: layer(...refusedLayers), message: `${name} may not import ${refusedLayers.join(", ")}.` }]
      : []),
    ...(typeLayers.length > 0
      ? [
          {
            regex: layer(...typeLayers),
            allowTypeImports: true,
            message: `${name} may only import types from ${typeLayers.join(", ")}.`,
          },
        ]
      : []),
  ];
}

const LAYER_RULES = [
  ...Object.keys(LAYERS).map((name) => ({ files: [`src/${name}/**`], patterns: patternsFor(name) })),
  // After its layer's own entry, which it replaces.
  { files: [`src/${CHART_ENGINE.folder}/**`], patterns: patternsFor("charts", [CHART_ENGINE.package]) },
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
/** Persistent stores the token contract forbids, beside `localStorage` and `sessionStorage`. */
const OTHER_STORE_GLOBALS = ["indexedDB", "caches"].map((name) => ({
  name,
  message: "Credentials stay in memory: no persistent browser store (constitution V).",
}));
/** HTML sinks: React escapes text, and nothing in the library may bypass it (strict CSP, constitution V). */
const HTML_SINK_GLOBALS = [{ name: "DOMParser", message: "No HTML from data (strict CSP)." }];
const HTML_SINK_PROPERTIES = [
  ...["innerHTML", "outerHTML", "insertAdjacentHTML", "srcdoc"].map((property) => ({
    property,
    message: "No HTML from data: React escapes text, keep it that way (strict CSP).",
  })),
  ...["write", "writeln"].map((property) => ({
    object: "document",
    property,
    message: "No HTML from data (strict CSP).",
  })),
];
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
      "no-restricted-globals": ["error", ...STORAGE_GLOBALS, ...OTHER_STORE_GLOBALS, ...HTML_SINK_GLOBALS],
      "no-restricted-properties": ["error", ...STORAGE_PROPERTIES, COOKIE_PROPERTY, ...HTML_SINK_PROPERTIES],
    },
  },
  {
    files: [PREFERENCE_STORE],
    rules: {
      "no-restricted-globals": ["error", ...OTHER_STORE_GLOBALS, ...HTML_SINK_GLOBALS],
      "no-restricted-properties": ["error", COOKIE_PROPERTY, ...HTML_SINK_PROPERTIES],
    },
  },
  {
    files: [COOKIE_CSRF_SOURCE],
    rules: { "no-restricted-properties": ["error", ...STORAGE_PROPERTIES, ...HTML_SINK_PROPERTIES] },
  },
];

/**
 * What only the types can tell: a promise nobody waits for hides its failure, and a `switch` that misses a new member
 * of a union does nothing with it. The other rules with types refuse what this repository does on purpose, such as
 * handing over a method its class has bound.
 */
const TYPED_RULES = {
  files: ["**/*.{ts,tsx}"],
  languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  rules: {
    "@typescript-eslint/no-floating-promises": "error",
    "@typescript-eslint/no-misused-promises": "error",
    "@typescript-eslint/await-thenable": "error",
    "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
  },
};

/**
 * How much one function may hold. Those over a limit from before it are counted by file in `eslint-suppressions.json`:
 * a file may not gain another, and one that is mended has to leave the list.
 */
const FUNCTION_LIMITS = [
  { files: ["src/**/*.{ts,tsx}", "playground/**/*.{ts,tsx}"], rules: { complexity: ["error", 10] } },
  {
    files: ["src/**/*.{ts,tsx}", "playground/**/*.{ts,tsx}"],
    // A battery is one function around all its tests.
    ignores: ["src/testing/vitest/**"],
    rules: { "max-lines-per-function": ["error", { max: 50, skipBlankLines: true, skipComments: true, IIFEs: true }] },
  },
];

export default tseslint.config(
  { ignores: ["specs", "dist", "coverage", "node_modules", "playwright-report", "test-results"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  ...LAYER_RULES.map(({ files, patterns }) => ({
    files,
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [...patterns, ...PRODUCTS] }],
    },
  })),
  {
    // The documented examples use the package's published names, as a consumer does.
    files: ["tests/docs/**"],
    rules: { "@typescript-eslint/no-restricted-imports": "off" },
  },
  ...SECURITY_RULES,
  TYPED_RULES,
  ...FUNCTION_LIMITS,
  {
    // A product hands React an async handler as it is; in the library, whose failures are its own, none may.
    files: ["tests/**", "playground/**"],
    rules: { "@typescript-eslint/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }] },
  },
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.{ts,tsx}", "playground/**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks },
    rules: { ...reactHooks.configs.recommended.rules },
  },
);
