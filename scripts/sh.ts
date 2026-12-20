import { parseArgs } from "node:util";
import { runLine } from "../os/boot/node/index.ts";

const { positionals } = parseArgs({ allowPositionals: true });
const [line] = positionals;

if (line === undefined) {
  throw new Error('Usage: pnpm sh "<line>"');
}

process.exitCode = await runLine("os", line, process.stdout);
