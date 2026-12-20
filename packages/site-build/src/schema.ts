import { Validator } from "@cfworker/json-schema";
import { z } from "zod";
import { isExternalLink, siteUrl } from "./links.ts";

const slug = z.string().slugify();

const id = z
  .string()
  .min(1)
  .max(80)
  .refine((value) => slug.parse(value) === value);

const text = z.string().min(1).max(500);
const longText = z.string().min(1).max(4000);
const year = z.int().min(1900).max(2200);
const external = text.refine(isExternalLink);

function isLink(value: string): boolean {
  if (isExternalLink(value)) {
    return true;
  }

  try {
    siteUrl(value, "/");

    return true;
  } catch {
    return false;
  }
}

const link = z.strictObject({
  label: text,
  href: text.refine(isLink),
});

const metric = z.strictObject({
  value: z.number(),
  unit: text,
  period: text,
  scope: text,
  source: external,
});

function hasUniqueItems(values: ReadonlyArray<string>): boolean {
  return values.length === new Set(values).size;
}

const references = z.array(id).max(100).refine(hasUniqueItems);
const section = z.enum(["projects", "timeline", "tools", "personal", "facts", "apps", "contact"]);
const sections = z.array(section).min(1).max(7).refine(hasUniqueItems);
const primary = z.enum(["resume", "projects", "contact"]);

const view = {
  sections,
  primary,
  showNotes: z.boolean(),
};

const site = z.strictObject({
  ...view,
  name: text,
  title: text,
  description: text,
  intro: longText,
  location: text,
  contact: external,
  fixture: z.boolean(),
  links: z.array(link).max(10),
  pinned: references,
  personal: longText,
  buttons: z.strictObject({
    resume: text,
    projects: text,
    contact: text,
  }),
});

const project = z.strictObject({
  id,
  title: text,
  summary: text,
  start: year,
  end: year,
  role: text,
  kind: text,
  team: z.boolean(),
  contribution: longText,
  outcome: longText,
  note: text,
  evidence: z.array(link).min(1),
  tools: references,
  related: references,
  metrics: z.array(metric),
  artwork: id,
});

const timeline = z.strictObject({
  id,
  title: text,
  start: year,
  end: year,
  projects: references,
});

const tool = z.strictObject({
  id,
  title: text,
  group: text,
});

const fact = z.strictObject({
  id,
  caption: text,
  project: id,
});

const pullRequest = z.strictObject({
  number: z.int().positive(),
  title: text,
  link: external,
  mergedAt: text,
  files: z.array(text),
});

const contributor = z.strictObject({
  login: text,
  profile: external,
  pulls: z.array(pullRequest),
});

const app = z.strictObject({
  id,
  version: text,
  package: text,
  command: id,
  route: text.refine(
    (value) =>
      value.startsWith("/apps/") && value.endsWith("/") && id.safeParse(value.slice(6, -1)).success,
  ),
  name: text,
  description: text,
  storage: text,
  limits: text,
  profiles: references,
  hidden: z.boolean(),
  stub: z.boolean(),
  uses: z.array(text),
  sha256: z.string().length(64),
});

export const contentSchemas = {
  site,
  project,
  app,
  profile: z.strictObject(view),
  timeline: z.array(timeline),
  tools: z.array(tool),
  facts: z.array(fact),
  contributors: z.array(contributor),
  exclusions: z.array(text),
};
export type Site = z.infer<typeof site>;
export type Project = z.infer<typeof project> & { body: string; source: string; href: string };
export type App = z.infer<typeof app>;
export type Profile = z.infer<typeof contentSchemas.profile>;
export type Contributor = z.infer<typeof contributor>;

const object = z.record(z.string(), z.unknown());

const keywords = new Set([
  "$schema",
  "type",
  "items",
  "minItems",
  "maxItems",
  "properties",
  "required",
  "additionalProperties",
  "enum",
  "minLength",
  "maxLength",
  "minimum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "maximum",
]);

function validateKeyword(key: string, value: unknown) {
  if (key === "additionalProperties" && typeof value !== "boolean") {
    throw new TypeError("Expected boolean");
  }
}

function schemaObject(input: unknown, depth = 0): Record<string, unknown> {
  if (depth > 12) {
    throw new Error("Schema nesting limit exceeded");
  }

  const schema = object.parse(input);

  for (const [key, value] of Object.entries(schema)) {
    if (!keywords.has(key)) {
      throw new Error(`Unsupported schema keyword: ${key}`);
    }

    if (key === "items") {
      schemaObject(value, depth + 1);
    } else if (key === "properties") {
      const properties = object.parse(value);

      for (const child of Object.values(properties)) {
        schemaObject(child, depth + 1);
      }
    } else {
      validateKeyword(key, value);
    }
  }

  return schema;
}

export function validateContent<T>(contract: z.ZodType<T>, schema: unknown, value: unknown): T {
  const validator = new Validator(schemaObject(schema), "7");
  const result = validator.validate(value);

  if (!result.valid) {
    const issue = result.errors[0];

    throw new Error(issue ? `${issue.instanceLocation} ${issue.error}` : "Invalid data");
  }

  return contract.parse(value);
}
