import { createLogger } from "~/usr/lib/runtime/core/log";

export const logger = createLogger({
  write({ level, message }) {
    const output = level === "info" ? process.stdout : process.stderr;

    output.write(`${message}\n`);
  },
});
export * from "~/boot/node/core/git";
