import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { contentSchemas } from "@packages/site-build";

void test("content schemas describe structural JSON contracts", () => {
  const project = z.toJSONSchema(contentSchemas.project, { target: "draft-7" });
  const profile = z.toJSONSchema(contentSchemas.profile, { target: "draft-7" });

  assert.equal(project.additionalProperties, false);
  assert.ok(Array.isArray(project.required));
  assert.equal(profile.additionalProperties, false);
  assert.ok(Array.isArray(profile.required));
});
