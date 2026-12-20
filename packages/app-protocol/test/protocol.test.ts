import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeMessage, encodeMessage } from "../src/index.ts";

void test("app protocol accepts versioned control messages and preserves IDs", () => {
  const message = encodeMessage({
    v: 1,
    type: "call",
    id: "request-1",
    handle: 2,
    method: "start",
    params: {},
  });

  assert.deepEqual(decodeMessage(message), {
    v: 1,
    type: "call",
    id: "request-1",
    handle: 2,
    method: "start",
    params: {},
  });
});

void test("app protocol rejects unknown, oversized and malformed messages", () => {
  assert.throws(() => decodeMessage('{"v":1,"type":"network"}'), { message: "INVALID_MESSAGE" });
  assert.throws(() => decodeMessage("x".repeat(16_001)), { message: "MESSAGE_TOO_LARGE" });
  assert.throws(() => decodeMessage('{"v":2,"type":"ready"}'), { message: "INVALID_MESSAGE" });
});
