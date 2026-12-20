import eslint from "@eslint/js";
import style from "@stylistic/eslint-plugin";
import { defineConfig } from "eslint/config";
import sonar, { configs } from "eslint-plugin-sonarjs";
import globals from "globals";
import type { Rule } from "eslint";
import imports from "eslint-plugin-import-x";
import unicorn from "eslint-plugin-unicorn";
import ts from "typescript-eslint";

const noComments: Rule.RuleModule = {
  create(context) {
    function inspect() {
      for (const comment of context.sourceCode.getAllComments()) {
        context.report({
          loc: comment.loc ?? context.sourceCode.getLocFromIndex(0),
          message: "Express intent in names, structure and tests.",
        });
      }
    }

    return { Program: inspect };
  },
};

const notApplicable = new Set([
  "file-header",
  "file-name-differ-from-class",
  "no-wildcard-import",
  "no-empty-test-file",
]);

const activeSonar = Object.entries(sonar.rules ?? {})
  .filter(([name, rule]) => !rule.meta?.deprecated && !notApplicable.has(name))
  .map(([name]): [string, "error"] => [`sonarjs/${name}`, "error"]);

const steps = ["multiline-const", "multiline-let", "multiline-expression", "block-like"];

export default defineConfig(
  {
    ignores: ["node_modules/**", ".next/**", "build/**", "dist/**", "coverage/**"],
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
      configs.recommended,
      unicorn.configs.recommended,
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    plugins: {
      "@stylistic": style,
      "import-x": imports,
      local: { rules: { "no-comments": noComments } },
    },
    rules: {
      ...Object.fromEntries(activeSonar),
      "local/no-comments": "error",
      "sonarjs/arrow-function-convention": ["error", { requireParameterParentheses: true }],
      "import-x/no-duplicates": ["error", { "prefer-inline": true }],
      "import-x/no-absolute-path": "error",
      "import-x/no-mutable-exports": "error",
      "import-x/no-self-import": "error",
      "@typescript-eslint/array-type": ["error", { default: "generic" }],
      "@typescript-eslint/consistent-type-definitions": ["error", "interface"],
      "@typescript-eslint/default-param-last": "error",
      "@typescript-eslint/no-redeclare": "error",
      "@typescript-eslint/no-shadow": "error",
      "@typescript-eslint/prefer-enum-initializers": "error",
      "@typescript-eslint/prefer-readonly": "error",
      "@typescript-eslint/prefer-reduce-type-parameter": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "inline-type-imports",
        },
      ],
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/no-non-null-assertion": "error",
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-expect-error": true }],
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-import-type-side-effects": "error",
      "@stylistic/padding-line-between-statements": [
        "error",
        {
          blankLine: "always",
          prev: ["const", "let", "directive", "import"],
          next: "*",
        },
        {
          blankLine: "any",
          prev: ["const", "let"],
          next: ["const", "let"],
        },
        {
          blankLine: "any",
          prev: "directive",
          next: "directive",
        },
        {
          blankLine: "any",
          prev: "import",
          next: "import",
        },
        {
          blankLine: "always",
          prev: "*",
          next: ["return", ...steps],
        },
        {
          blankLine: "always",
          prev: steps,
          next: "*",
        },
      ],
      "@stylistic/comma-dangle": ["error", "always-multiline"],
      "@stylistic/max-statements-per-line": "error",
      "@stylistic/no-extra-semi": "error",
      "@stylistic/no-trailing-spaces": "error",
      "@stylistic/quotes": ["error", "double", { avoidEscape: true }],
      "@stylistic/list-style": [
        "error",
        {
          overrides: {
            "()": "off",
            "[]": "off",
            "<>": "off",
            ObjectExpression: { singleLine: { maxItems: 1 } },
          },
        },
      ],
      "@stylistic/brace-style": ["error", "1tbs", { allowSingleLine: false }],
      "@stylistic/space-before-blocks": "error",
      "@stylistic/keyword-spacing": "error",
      "@stylistic/arrow-spacing": "error",
      "@stylistic/comma-spacing": "error",
      "@stylistic/no-multi-spaces": "error",
      "@stylistic/space-in-parens": "error",
      "@stylistic/semi": ["error", "always"],
      "@stylistic/eol-last": "error",
      "no-restricted-syntax": [
        "error",
        "TSAsExpression",
        "TSTypeAssertion",
        "Literal[regex]",
        'NewExpression[callee.name="RegExp"]',
      ],
      "accessor-pairs": "error",
      "line-comment-position": "error",
      "max-params": ["error", 7],
      "new-cap": "error",
      "no-alert": "error",
      "no-await-in-loop": "error",
      "no-caller": "error",
      "no-constructor-return": "error",
      "no-continue": "error",
      "no-extend-native": "error",
      "no-extra-bind": "error",
      "no-lone-blocks": "error",
      "no-lonely-if": "error",
      "no-multi-str": "error",
      "no-nested-ternary": "error",
      "no-new-func": "error",
      "no-octal-escape": "error",
      "no-proto": "error",
      "no-self-compare": "error",
      "no-sequences": "error",
      "no-template-curly-in-string": "error",
      "no-undef-init": "error",
      "no-unmodified-loop-condition": "error",
      "no-unneeded-ternary": "error",
      "no-unreachable-loop": "error",
      "no-useless-call": "error",
      "no-useless-rename": "error",
      "prefer-object-has-own": "error",
      "prefer-object-spread": "error",
      "prefer-template": "error",
      "no-console": "error",
      radix: "error",
      curly: ["error", "all"],
      eqeqeq: ["error", "always"],
      "no-var": "error",
      "prefer-const": "error",
      "no-implicit-coercion": "error",
      "no-eval": "error",
      "no-throw-literal": "error",
      "object-shorthand": "error",
    },
  },
  {
    files: ["packages/**/*.test.ts"],
    rules: { "sonarjs/no-empty-test-file": "error" },
  },
  {
    files: ["os/boot/compartment.ts"],
    languageOptions: { globals: { Compartment: "readonly" } },
  },
  {
    files: ["packages/fs/src/missing.ts"],
    rules: { "unicorn/no-null": "off" },
  },
  {
    files: ["test/**/*.ts"],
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
    rules: {
      "max-lines": [
        "error",
        {
          max: 300,
          skipBlankLines: true,
          skipComments: true,
        },
      ],
    },
  },
  {
    files: ["scripts/**/*.ts"],
    rules: {
      "max-lines": [
        "error",
        {
          max: 100,
          skipBlankLines: true,
          skipComments: true,
        },
      ],
    },
  },
  {
    files: [
      "packages/kernel/src/kernel.ts",
      "packages/kernel/test/kernel.test.ts",
      "packages/tty/src/screen.ts",
      "os/boot/session.ts",
      "os/boot/boot.ts",
      "packages/wm/src/model.ts",
      "packages/kernel/src/mounts.ts",
      "packages/shell/src/line.ts",
      "packages/fs/src/tree.ts",
      "packages/kernel/src/resources.ts",
      "packages/kernel/src/process.ts",
      "packages/fs/src/workspace.ts",
      "scripts/tooling/origins.ts",
      "scripts/tooling/release.ts",
      "scripts/tooling/pins.ts",
      "scripts/tooling/compile.ts",
      "scripts/boundaries.ts",
    ],
    rules: { "max-lines": "off" },
  },
  {
    files: ["**/*.{js,jsx,tsx,cjs,mjs,mts,cts}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "Program",
          message: "Use native TypeScript (.ts) for project code.",
        },
      ],
    },
  },
);
