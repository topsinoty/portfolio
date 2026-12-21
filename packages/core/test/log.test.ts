import assert from "node:assert/strict";
import { test } from "node:test";
import { createLogBuffer, createLogger, type LogRecord } from "@packages/core";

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

void test("the log buffer keeps only its configured recent records", () => {
  const buffer = createLogBuffer(2);

  buffer.logger.info("first");
  buffer.logger.warn("second");
  buffer.logger.error("third");

  assert.deepEqual(buffer.lines(), ["[warn] second", "[error] third"]);
});
