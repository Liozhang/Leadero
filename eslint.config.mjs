// @ts-check Let TS check this config file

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
  // ── B1: 禁止消费端使用原生交互元素 ──
  //    Hub 全量采用 shadcn Base UI 后,交互控件(button/input/select/textarea)
  //    必须 from @/components/ui/*,防止"100% 采用"状态悄悄回退。ui/ 目录白名单
  //    放行(原语/molecule 的底层实现允许用原生元素,这是它们的实现细节)。
  //    现状:src/react 下 ui/ 之外 0 违例,故设为 error 不破坏既有构建。
  {
    files: ["src/react/**/*.tsx"],
    ignores: ["src/react/components/ui/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.name='button']",
          message:
            "Do not use raw <button>. Import Button from @/components/ui/button (shadcn Base UI). ui/ primitives are exempt.",
        },
        {
          selector: "JSXOpeningElement[name.name='input']",
          message:
            "Do not use raw <input>. Use Input (@/components/ui/input) or NumberField (@/components/ui/number-field). ui/ primitives are exempt.",
        },
        {
          selector: "JSXOpeningElement[name.name='select']",
          message:
            "Do not use raw <select>. Use Select (@/components/ui/select) or Combobox (@/components/ui/combobox). ui/ primitives are exempt.",
        },
        {
          selector: "JSXOpeningElement[name.name='textarea']",
          message:
            "Do not use raw <textarea>. Use Textarea (@/components/ui/textarea). ui/ primitives are exempt.",
        },
      ],
    },
  },
];
