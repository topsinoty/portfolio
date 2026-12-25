import type { Writable } from "node:stream";

function writer(output: Writable) {
  return (...fields: ReadonlyArray<string | number>) => {
    output.write(`${fields.join(" ")}\n`);
  };
}

export const logger = { info: writer(process.stdout), warn: writer(process.stderr) };
export * from "@scripts/core/git";
export * from "@scripts/core/run";
