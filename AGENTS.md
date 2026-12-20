# Project conventions

The framework-free site runs on the Node and npm versions pinned in `package.json`. Use `npm ci` and `npm run check`. Project scripts run as native TypeScript.

Use `.ts` files and package barrels for cross-package imports. Prefer validating data with Zod or a dedicated parser. Keep type assertions, suppression comments and regular expressions out of project code.

Package sources live in `packages/` and the editable distribution in `os/`. After testing and committing package changes, run `npm run lock`, review the updated catalog and locks and verify with `npm run check:locks`.
