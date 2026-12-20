# Quality gate

Use Node 26.15.1 and npm 12.2.3 for a release. Run `npm ci --ignore-scripts` and `npm run check`. Node runs the TypeScript sources directly. The package lock pins each dependency. TypeScript 6.0.3 is the newest stable release supported by both the installed typescript-eslint and SonarJS plugins.

The compiler checks declarations from dependencies. Total TypeScript Reset applies to the whole project, including DOM storage. Compile-only tests require callers to narrow JSON, fetch and storage values from `unknown`.

ESLint checks every source file with type-aware strict and stylistic rules, Unicorn and active SonarJS rules. The gate rejects warnings, casts, regular expressions, direct console calls, source comments and inline suppressions. The only null sentinel is the missing result in `fs@1`. A deliberately invalid in-memory sample verifies the gate on every complete lint run.

Code shared across packages goes through `src/index.ts`. Host-only Node implementations have a separate `node/index.ts` barrel. Domain packages cannot import Node or project host code. Browser services and storage implement explicit interfaces. The package compiler rejects undeclared executable dependencies and checks exported symbols against `os/usr/share/interfaces/*.toml`.

Run `npm run lint -- --fix` followed by `npm run format` to apply automatic fixes. The stylistic rules enforce braces, spacing, blank lines, quote style, semicolons and multiline object layout. Prettier also parses Liquid and TOML. Stylelint checks CSS. `npm run lint:unused` analyzes entry points and unused dependencies with Knip.

Run `npm run build`, `npm run lint:html` and `npm run check:links` to check generated HTML, routes, assets and fragments offline. Linux x64 uses Lychee 0.24.2 with pinned archive and executable hashes. Other platforms use the same release from PATH. `npm run check:external` optionally checks external URLs on a connected machine.
