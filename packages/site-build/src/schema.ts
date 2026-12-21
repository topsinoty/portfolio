import { z } from "zod";

const id = z.string().min(1).max(80);

const text = z.string().min(1).max(500);
const longText = z.string().min(1).max(4000);
const year = z.int().min(1900).max(2200);

const link = z.strictObject({
  label: text,
  href: text,
});

const metric = z.strictObject({
  value: z.number(),
  unit: text,
  period: text,
  scope: text,
  source: text,
});

const references = z.array(id).max(100);
const section = z.enum(["projects", "timeline", "tools", "personal", "facts", "apps", "contact"]);
const sections = z.array(section).min(1).max(7);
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
  contact: text,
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
  link: text,
  mergedAt: text,
  files: z.array(text),
});

const contributor = z.strictObject({
  login: text,
  profile: text,
  pulls: z.array(pullRequest),
});

const app = z.strictObject({
  id,
  version: text,
  package: text,
  command: id,
  route: text,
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
