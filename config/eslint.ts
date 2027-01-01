import paths from "node:path";
import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import { configs as sonar } from "eslint-plugin-sonarjs";
import globals from "globals";
import imports from "eslint-plugin-import-x";
import unicorn from "eslint-plugin-unicorn";
import ts from "typescript-eslint";
import { boundaries } from "./boundaries.ts";
import { noComments } from "./no-comments.ts";

const root = paths.dirname(import.meta.dirname);

const enabled = [
  "@typescript-eslint/default-param-last",
  "@typescript-eslint/no-import-type-side-effects",
  "@typescript-eslint/no-redeclare",
  "@typescript-eslint/no-shadow",
  "@typescript-eslint/prefer-enum-initializers",
  "@typescript-eslint/prefer-readonly",
  "accessor-pairs",
  "new-cap",
  "no-alert",
  "no-caller",
  "no-constructor-return",
  "no-continue",
  "no-eval",
  "no-extend-native",
  "no-extra-bind",
  "no-implicit-coercion",
  "no-lone-blocks",
  "no-lonely-if",
  "no-multi-str",
  "no-nested-ternary",
  "no-new-func",
  "no-octal-escape",
  "no-proto",
  "no-self-compare",
  "no-sequences",
  "no-template-curly-in-string",
  "no-throw-literal",
  "no-undef-init",
  "no-unmodified-loop-condition",
  "no-unneeded-ternary",
  "no-unreachable-loop",
  "no-useless-call",
  "no-useless-rename",
  "object-shorthand",
  "prefer-object-has-own",
  "prefer-object-spread",
  "prefer-template",
  "radix",
];

const bans = [
  "TSAsExpression",
  "TSTypeAssertion",
  "Literal[regex]",
  'NewExpression[callee.name="RegExp"]',
];

export default defineConfig(
  {
    ignores: [
      ".agents/**",
      ".claude/**",
      "node_modules/**",
      "build/**",
      "modules/boot/modules/**",
      "os/boot/modules/**",
      "tools/*/build/**",
      "docs/examples/**",
      "target/**",
      "dist/**",
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
  },
  eslint.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [
      ts.configs.strictTypeChecked,
      ts.configs.stylisticTypeChecked,
      sonar.recommended,
      unicorn.configs.recommended,
    ],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: true, tsconfigRootDir: root },
    },
    plugins: { "import-x": imports, local: { rules: { "no-comments": noComments } } },
    settings: {
      "import-x/resolver-next": [
        imports.createNodeResolver({
          extensions: [".ts", ".mjs", ".cjs", ".js", ".json", ".node"],
          tsconfig: { configFile: `${root}/tsconfig.json` },
        }),
      ],
    },
    rules: {
      ...Object.fromEntries(enabled.map((name) => [name, "error"])),
      "one-var": ["error", "never"],
      "max-params": ["error", 7],
      "local/no-comments": "error",
      "import-x/no-duplicates": ["error", { "prefer-inline": true }],
      "import-x/no-absolute-path": "error",
      "import-x/no-mutable-exports": "error",
      "import-x/no-self-import": "error",
      "@typescript-eslint/array-type": ["error", { default: "generic" }],
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-expect-error": true }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "no-restricted-syntax": ["error", ...bans],
      "no-console": "error",
      curly: ["error", "all"],
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  {
    files: ["os/boot/**/*.ts"],
    ignores: ["os/boot/display/**"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "document", message: "Only the display server touches the page." },
        { name: "window", message: "Only the display server touches the page." },
      ],
    },
  },
  {
    files: ["os/boot/display/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...bans,
        {
          selector: 'Property[key.name="state"] > Literal[value=true]',
          message: "Components render from the properties the display server gives them.",
        },
      ],
    },
  },
  {
    files: ["tests/**/*.ts"],
    rules: {
      "unicorn/isolated-functions": [
        "error",
        {
          overrideGlobals: {
            document: "readonly",
            window: "readonly",
            localStorage: "readonly",
            sessionStorage: "readonly",
            Worker: "readonly",
            navigator: "readonly",
            location: "readonly",
            PerformanceObserver: "readonly",
            MutationObserver: "readonly",
            MessageChannel: "readonly",
            HTMLInputElement: "readonly",
            HTMLElement: "readonly",
            HTMLTextAreaElement: "readonly",
          },
        },
      ],
    },
  },
  {
    files: ["**/*.ts"],
    rules: { "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }] },
  },
  {
    files: ["modules/**/*.ts", "os/**/*.ts"],
    ignores: ["os/boot/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "Program", message: "Host code lives only in os/boot." },
      ],
    },
  },
  {
    files: ["**/*.{js,jsx,tsx,cjs,mjs,mts,cts}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: "Program", message: "Use native TypeScript (.ts) for project code." },
      ],
    },
  },
  {
    files: ["os/**/*.ts", "scripts/**/*.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: ["./*", "../*"] }] },
  },
  boundaries,
);
