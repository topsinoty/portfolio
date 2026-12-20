import { logger } from "../packages/foundation/node/index.ts";
import { ESLint } from "eslint";
import config from "../eslint.config.ts";

import { checkSources } from "./boundaries.ts";

await checkSources();
const isFix = process.argv.includes("--fix");
const targets = process.argv.slice(2).filter((argument) => argument !== "--fix");

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: config,
  fix: isFix,
});

const results = await eslint.lintFiles(targets.length > 0 ? targets : ["."]);

if (isFix) {
  await ESLint.outputFixes(results);
}

if (results.some((result) => result.warningCount + result.errorCount > 0)) {
  const formatter = await eslint.loadFormatter("stylish");

  logger.error(await formatter.format(results));
  process.exitCode = 1;
}

if (!isFix && targets.length === 0) {
  const fixture =
    "// ignored\nexport function read( input : unknown ){if(input) console.log(input as string);return /x/;}";

  const [failure] = await eslint.lintText(fixture, { filePath: "scripts/lint.ts" });
  const seen = new Set(failure?.messages.map((message) => message.ruleId));

  const required = [
    "local/no-comments",
    "no-console",
    "curly",
    "no-restricted-syntax",
    "@typescript-eslint/consistent-type-assertions",
    "@stylistic/space-in-parens",
  ];

  for (const rule of required) {
    if (!seen.has(rule)) {
      throw new Error(`Missing quality check ${rule}`);
    }
  }
}
