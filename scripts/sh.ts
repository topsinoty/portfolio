import { parseArgs } from "node:util";
import { runLine } from "./tooling/index.ts";

const { positionals } = parseArgs({ allowPositionals: true });
const [line] = positionals;

if (line === undefined) {
  throw new Error('Usage: npm run sh -- "<line>"');
}

process.exitCode = await runLine("os", line, process.stdout);
