import eslint from '@eslint/js';
import style from '@stylistic/eslint-plugin';
import { defineConfig } from 'eslint/config';
import { configs as sonar } from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
import ts from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      'node_modules/**',
      '.next/**',
      'out/**',
      'build/**',
      'dist/**',
      'coverage/**',
      'next-env.d.ts',
    ],
  },
  {
    linterOptions: { reportUnusedDisableDirectives: 'error', reportUnusedInlineConfigs: 'error' },
  },
  eslint.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [
      ts.configs.strictTypeChecked,
      ts.configs.stylisticTypeChecked,
      sonar.recommended,
      unicorn.configs.recommended,
    ],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: { '@stylistic': style },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/ban-ts-comment': ['error', { 'ts-expect-error': true }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@stylistic/brace-style': ['error', '1tbs', { allowSingleLine: false }],
      '@stylistic/space-before-blocks': 'error',
      '@stylistic/keyword-spacing': 'error',
      '@stylistic/arrow-spacing': 'error',
      '@stylistic/comma-spacing': 'error',
      '@stylistic/no-multi-spaces': 'error',
      '@stylistic/space-in-parens': 'error',
      '@stylistic/semi': ['error', 'always'],
      '@stylistic/eol-last': 'error',
      'no-restricted-syntax': [
        'error',
        'TSAsExpression',
        'TSTypeAssertion',
        'Literal[regex]',
        'NewExpression[callee.name="RegExp"]',
      ],
      curly: ['error', 'all'],
      eqeqeq: ['error', 'always'],
      'no-var': 'error',
      'prefer-const': 'error',
      'no-implicit-coercion': 'error',
      'no-eval': 'error',
      'no-throw-literal': 'error',
      'object-shorthand': 'error',
    },
  },
  {
    files: ['test/**/*.ts'],
    rules: {
      'unicorn/isolated-functions': [
        'error',
        {
          overrideGlobals: {
            document: 'readonly',
            window: 'readonly',
            localStorage: 'readonly',
            sessionStorage: 'readonly',
            Worker: 'readonly',
            navigator: 'readonly',
            location: 'readonly',
            PerformanceObserver: 'readonly',
            MessageChannel: 'readonly',
            HTMLInputElement: 'readonly',
            HTMLElement: 'readonly',
            HTMLTextAreaElement: 'readonly',
          },
        },
      ],
    },
  },
  {
    files: ['**/*.{js,jsx,tsx,cjs,mjs,mts,cts}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        { selector: 'Program', message: 'Use native TypeScript (.ts) for project code.' },
      ],
    },
  },
);
