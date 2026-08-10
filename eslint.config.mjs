// @ts-check Let TS check this config file

<<<<<<< HEAD
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["build/**", ".scaffold/**", "node_modules/**", "scripts/"],
  },
  {
    extends: [eslint.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      "no-restricted-globals": [
        "error",
        { message: "Use `Zotero.getMainWindow()` instead.", name: "window" },
        {
          message: "Use `Zotero.getMainWindow().document` instead.",
          name: "document",
        },
        {
          message: "Use `Zotero.getActiveZoteroPane()` instead.",
          name: "ZoteroPane",
        },
        "Zotero_Tabs",
      ],

      "@typescript-eslint/ban-ts-comment": [
        "warn",
        {
          "ts-expect-error": "allow-with-description",
          "ts-ignore": "allow-with-description",
          "ts-nocheck": "allow-with-description",
          "ts-check": "allow-with-description",
        },
      ],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": [
        "off",
        {
          ignoreRestArgs: true,
        },
      ],
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
);
=======
import zotero from "@zotero-plugin/eslint-config";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

// `zotero()` only honors `options.overrides` — it drops a top-level
// `ignores` field. So we spread its returned array and append our own
// ignore + override objects afterwards.
const baseConfig = zotero({
  overrides: [
    {
      files: ["**/*.ts"],
      rules: {
        "@typescript-eslint/no-unused-vars": [
          "warn",
          {
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrorsIgnorePattern: "^_",
          },
        ],
      },
    },
    {
      files: ["**/*.tsx"],
      rules: {
        "@typescript-eslint/no-unused-vars": [
          "error",
          {
            argsIgnorePattern: "^_",
            varsIgnorePattern: "^_",
            caughtErrorsIgnorePattern: "^_",
          },
        ],
      },
    },
    // ── test/ — mocha specs executed INSIDE Zotero via `zotero-plugin test`.
    //    They legitimately reference host globals injected by the runner:
    //    mocha (describe/it/beforeEach/...), Zotero, Components, Services,
    //    IOUtils/PathUtils, browser APIs (window/document). Without these
    //    globals every line flags `no-undef` even though the code is correct
    //    for its runtime.
    {
      files: ["test/**/*.{js,mjs}"],
      languageOptions: {
        globals: {
          ...globals.mocha,
          ...globals.browser,
          // A few specs are Node ESM scripts (e.g. local-embedding.test.mjs)
          // using process/performance — include node globals too.
          ...globals.node,
          // Zotero-specific host objects not covered by `browser`.
          Zotero: "readonly",
          Components: "readonly",
          Services: "readonly",
          ChromeUtils: "readonly",
          XPCOMUtils: "readonly",
          // Zotero/Firefox file-IO globals (ChromeWindow scope).
          IOUtils: "readonly",
          PathUtils: "readonly",
          // mocha+zotero runner also injects chai assertions.
          expect: "readonly",
          assert: "readonly",
        },
      },
    },
    // ── scripts/ — Node.js build/deploy helper scripts.
    {
      files: ["scripts/**/*.{js,cjs,mjs}"],
      languageOptions: {
        globals: {
          ...globals.node,
        },
      },
    },
    // ── zotero-plugin.config.ts — a Node ESM build config that legitimately
    //    uses require() to read files at build time. Suppressed here rather
    //    than globally so real require-imports in src stay forbidden.
    {
      files: ["zotero-plugin.config.ts"],
      rules: {
        "@typescript-eslint/no-require-imports": "off",
      },
    },
  ],
});

// React Hooks linting. eslint-plugin-react-hooks v7 ships an aggressively
// strict `recommended` preset (use-memo / purity / immutability / ...) that
// would flood this existing codebase with new errors. We register the plugin
// manually and enable only the two classic, universally-adopted rules so the
// pre-existing `// eslint-disable-* react-hooks/exhaustive-deps` directives
// in the code are honored (previously they were no-ops because the plugin
// was missing, which surfaced as "rule not found").
export default [
  ...baseConfig,
  {
    // Hooks live in both .tsx (components) and .ts (e.g. src/react/hooks/*),
    // so the plugin must apply to both.
    files: ["**/*.tsx", "**/*.jsx", "**/*.ts"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  // Vendored / generated content must not be linted — it is third-party or
  // build output, not project source. Appended after `zotero()` because that
  // helper does not forward a top-level `ignores` option.
  {
    ignores: [
      "addon/**",
      ".scaffold/**",
      "build/**",
      "node_modules/**",
      "tmp/**",
      "**/*.d.ts",
    ],
  },
];
>>>>>>> feat/baseui-reui-tailwind-migration
