import * as z from "zod/mini";
import type { Command } from "~/lib/command";

export const word = z.string().check(z.minLength(1));

export const words = z.array(word);

export const natural = z.int().check(z.minimum(0));

export const optional = z.exactOptional(z.boolean());

export const map = z.exactOptional(z.record(z.string(), z.string()));

export const policy = z.object({ interval: natural, deadline: natural, budget: natural });

export const sources = z.array(z.string());

export const command = z.object({
  name: word,
  package: word,
  path: word,
  usage: word,
  description: word,
  subcommands: map,
  sources: z.exactOptional(sources),
});

export const service = z.object({
  name: word,
  version: word,
  provider: word,
  access: z.enum(["open", "system", "ask", "declared"]),
  methods: words,
});

export const run = z.custom<Command["run"]>((value) => typeof value === "function");

export const text = z.string();

export const spec = z.object({ name: text, usage: text, description: text });

export const commandModule = z.object({ run, spec });

export const rect = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });

export const placement = z.object({
  rect,
  key: word,
  program: word,
  args: z.array(z.string()),
  cwd: word,
  title: z.string(),
  workspace: z.int(),
  state: z.enum(["normal", "maximized", "minimized"]),
  z: z.int(),
});

export const savedDesk = z.object({ workspace: z.int(), windows: z.array(placement) });

export const transcripts = z.record(z.string(), z.string());

export const moduleFile = z.object({
  label: z.string(),
  size: natural,
  imports: z.array(z.string()),
});

export const executable = z.object({ entry: z.string(), target: z.exactOptional(z.string()) });

export const installed = z.object({ id: z.string(), version: z.string() });

export const archive = z.object({
  modules: z.array(moduleFile),
  paths: z.record(z.string(), executable),
  services: z.record(z.string(), z.string()),
  installed: z.record(z.string(), installed),
});
