# Quality gate

Run `npm ci` with Node 26.7.0, then `npm run check`. The gate rejects TypeScript errors, lint warnings, and formatting differences. ESLint uses type-aware strict and stylistic rules, SonarJS recommended rules, and explicit brace and equality rules. Prettier enforces whitespace, braces, indentation, quote style, and line endings.

The legacy Next.js site under `src/`, together with `next.config.ts` and `postcss.config.mjs`, is temporarily exempt from ESLint and Prettier while the framework-free site replaces it. The exemption must be removed in the site replacement milestone. New code outside these paths is subject to the gate.
