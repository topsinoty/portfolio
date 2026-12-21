import assert from "node:assert/strict";
import { test } from "node:test";
import { ESLint } from "eslint";

void test("lint refuses comments, console, casts, regex and loose formatting", async () => {
  const eslint = new ESLint();

  const fixture =
    "// ignored\nexport function read( input : unknown ){if(input) console.log(input as string);return /x/;}";

  const [result] = await eslint.lintText(fixture, { filePath: "os/boot/node/shell.ts" });
  const seen = new Set(result?.messages.map((message) => message.ruleId));

  for (const rule of [
    "local/no-comments",
    "no-console",
    "curly",
    "no-restricted-syntax",
    "@typescript-eslint/consistent-type-assertions",
    "@stylistic/space-in-parens",
  ]) {
    assert.ok(seen.has(rule), rule);
  }
});
