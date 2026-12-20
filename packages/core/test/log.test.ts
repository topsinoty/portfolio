import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogger, type LogRecord } from "../src/index.ts";

void test("diagnostics go through the selected output with their severity and message", () => {
  const records: Array<LogRecord> = [];

  const logger = createLogger({
    write(record) {
      records.push(record);
    },
  });

  logger.info("Started", 3, "programs");
  logger.warn("Quota low");
  logger.error("Missing source");

  assert.deepEqual(records, [
    {
      level: "info",
      message: "Started 3 programs",
    },
    {
      level: "warn",
      message: "Quota low",
    },
    {
      level: "error",
      message: "Missing source",
    },
  ]);
});
