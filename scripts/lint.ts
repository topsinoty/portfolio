import { ESLint } from 'eslint';
import config from '../eslint.config.ts';

import { checkSources } from './boundaries.ts';

await checkSources();
const isFix = process.argv.includes('--fix');
const targets = process.argv.slice(2).filter((argument) => argument !== '--fix');
const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: config, fix: isFix });
const results = await eslint.lintFiles(targets.length > 0 ? targets : ['.']);
if (isFix) {
  await ESLint.outputFixes(results);
}
if (results.some((result) => result.warningCount + result.errorCount > 0)) {
  const formatter = await eslint.loadFormatter('stylish');
  console.error(await formatter.format(results));
  process.exitCode = 1;
}
