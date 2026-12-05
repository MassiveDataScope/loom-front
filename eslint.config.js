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

const REACT = pkg("react", "react-dom");
const ARROW = pkg("apache-arrow");
const FETCH = pkg("openapi-fetch");
const VIRTUAL = pkg("@tanstack/react-virtual");

/** What each layer may NOT import (constitution IV; contracts/public-api.md). */
const LAYER_RULES = [
  {
    files: ["src/core/**"],
    patterns: [
      { regex: REACT, message: "core has no dependencies." },
      { regex: ARROW, message: "core has no dependencies." },
      { regex: FETCH, message: "core has no dependencies." },
      { regex: VIRTUAL, message: "core has no dependencies." },
      { regex: layer("http", "arrow", "react", "ui", "grid"), message: "core depends on no other layer." },
    ],
  },
  {
    files: ["src/http/**"],
    patterns: [
      { regex: REACT, message: "http must stay free of React." },
      { regex: ARROW, message: "http must stay free of Arrow." },
      { regex: VIRTUAL, message: "http must stay free of UI libraries." },
      { regex: layer("arrow", "react", "ui", "grid"), message: "http depends only on core." },
    ],
  },
  {
    files: ["src/arrow/**"],
    patterns: [
      { regex: REACT, message: "arrow must stay free of React." },
      { regex: FETCH, message: "arrow decodes streams; HTTP belongs to the consumer's transport." },
      { regex: VIRTUAL, message: "arrow must stay free of UI libraries." },
      { regex: layer("http", "react", "ui", "grid"), message: "arrow depends only on core." },
    ],
  },
  {
    files: ["src/react/**"],
    patterns: [
      { regex: FETCH, message: "react binds controllers; it does not do HTTP." },
      { regex: VIRTUAL, message: "react holds hooks, not UI pieces." },
      { regex: layer("http", "ui", "grid"), message: "react depends on core and on Arrow types only." },
      {
        regex: ARROW,
        allowTypeImports: true,
        message: "react may only import types from Arrow, so JSON-only consumers never load it.",
      },
      {
        regex: layer("arrow"),
        allowTypeImports: true,
        message: "react may only import types from the arrow layer.",
      },
    ],
  },
  {
    files: ["src/ui/**"],
    patterns: [
      { regex: FETCH, message: "ui never does HTTP." },
      { regex: ARROW, message: "ui never reads Arrow; grid does." },
      { regex: VIRTUAL, message: "virtualisation belongs to grid." },
      { regex: layer("http", "arrow", "react", "grid"), message: "ui depends only on core types." },
      { regex: layer("core"), allowTypeImports: true, message: "ui may only import types from core." },
    ],
  },
  {
    files: ["src/grid/**"],
    patterns: [
      { regex: FETCH, message: "grid never does HTTP." },
      { regex: layer("http", "react"), message: "grid depends on arrow, ui and core types." },
      { regex: layer("core"), allowTypeImports: true, message: "grid may only import types from core." },
      {
        regex: layer("arrow"),
        allowTypeImports: true,
        message: "grid may only import types from arrow, so it never loads apache-arrow at run time.",
      },
    ],
  },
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
