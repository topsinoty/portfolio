import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { contentSchemas, validateContent } from "@packages/site-build";

void test("the checked-in JSON Schema can narrow a Zod contract but never allow unexpected fields", () => {
  const schema = contentSchemas.exclusions;
  const generated = z.toJSONSchema(schema, { target: "draft-7" });

  assert.deepEqual(validateContent(schema, generated, ["visitor"]), ["visitor"]);

  assert.throws(() =>
    validateContent(
      schema,
      {
        ...generated,
        maxItems: 0,
      },
      ["visitor"],
    ),
  );

  assert.throws(() => validateContent(schema, { type: "array" }, [3]));
  assert.throws(() => validateContent(schema, { $ref: "https://remote.test" }, []));
  assert.throws(() => validateContent(schema, { pattern: "never" }, []));
});

void test("measurements require a unit, scope, period and safe source", () => {
  const source = {
    value: 3,
    unit: "ms",
    scope: "mobile",
    period: "2025",
    source: "https://example.com/result",
  };

  const schema = contentSchemas.project.shape.metrics.element;

  assert.ok(schema.safeParse(source).success);

  assert.equal(
    schema.safeParse({
      ...source,
      scope: "",
    }).success,
    false,
  );

  assert.equal(
    schema.safeParse({
      ...source,
      source: "javascript:bad()",
    }).success,
    false,
  );
});

void test("profiles can rearrange content without changing shared claims", () => {
  const profile = {
    sections: ["projects", "tools"],
    primary: "projects",
    showNotes: false,
  };

  assert.ok(contentSchemas.profile.safeParse(profile).success);

  for (const change of [
    { name: "changed" },
    { sections: ["tools", "tools"] },
    { sections: ["unknown"] },
  ]) {
    assert.equal(
      contentSchemas.profile.safeParse({
        ...profile,
        ...change,
      }).success,
      false,
    );
  }
});
