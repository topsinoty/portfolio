# Quality gate

Run `npm ci` with Node 26.7.0, then `npm run check`. The gate rejects TypeScript errors, lint warnings, and formatting differences. ESLint uses type-aware strict and stylistic rules, the Unicorn and SonarJS recommended rules, and explicit brace and equality rules. Prettier enforces whitespace, braces, indentation, quote style, and line endings.

Node runs the TypeScript scripts and imports the ESLint config directly. The gate checks every package source and test. Imports across package boundaries must use `src/index.ts`. Type assertions, non-null assertions, regular expressions and TypeScript suppression comments are rejected. `npm run format` applies the formatting rules, and `npm run lint -- --fix` applies safe automatic lint fixes.

The legacy Next.js site under `src/`, together with `next.config.ts` and `postcss.config.mjs`, is temporarily exempt from ESLint and Prettier while the framework-free site replaces it. The exemption must be removed in the site replacement milestone. New code outside these paths is subject to the gate.
