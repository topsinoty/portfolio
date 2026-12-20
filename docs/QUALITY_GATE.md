# Quality gate

Run `npm ci` with Node 26.7.0, then `npm run check`. The gate rejects TypeScript errors, lint warnings, and formatting differences. ESLint uses type-aware strict and stylistic rules, the Unicorn and SonarJS recommended rules, and explicit brace and equality rules. Prettier enforces whitespace, braces, indentation, quote style, and line endings.

Node runs the TypeScript scripts and imports the ESLint config directly. The gate checks every package source and test. Imports across package boundaries must use `src/index.ts`. Type assertions, non-null assertions, regular expressions and TypeScript suppression comments are rejected. `npm run format` applies the formatting rules, and `npm run lint -- --fix` applies safe automatic lint fixes.

Stylelint checks CSS. Prettier also parses Liquid templates and TOML files. Run `npm run build` and `npm run check:links` to validate generated routes, assets and fragments offline. The Linux x64 checker is pinned by archive and executable hash. Other platforms use Lychee 0.24.2 on PATH. `npm run check:external` optionally checks external URLs on a connected machine.
