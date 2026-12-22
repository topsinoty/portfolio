import { createLogger } from "../src/index.ts";

export const logger = createLogger({
  write({ level, message }) {
    const output = level === "info" ? process.stdout : process.stderr;

    output.write(`${message}\n`);
  },
});
export * from "./git.ts";
