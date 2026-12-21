import * as z from "zod/mini";
import type { Command } from "~/usr/lib/command";

export const word = z.string().check(z.minLength(1));

export const words = z.array(word);

export const natural = z.int().check(z.minimum(0));

export const optional = z.exactOptional(z.boolean());

export const map = z.exactOptional(z.record(z.string(), z.string()));

export const policy = z.object({
  interval: natural,
  deadline: natural,
  budget: natural,
  pool: z.exactOptional(word),
});

export const sources = z.array(z.string());

export const command = z.object({
  name: word,
  package: word,
  path: word,
  usage: word,
  description: word,
  flags: map,
  subcommands: map,
  sources: z.exactOptional(sources),
  graphical: optional,
});

export const service = z.object({
  name: word,
  version: word,
  provider: word,
  access: z.enum(["open", "system", "ask", "declared"]),
  methods: words,
});

export const positive = z.int().check(z.minimum(1));

export const hosts = z.strictObject({
  interval_ms: positive,
  deadline_ms: positive,
  memory_mb: positive,
  pool: z.string().check(z.minLength(1)),
  program_pool: z.string().check(z.minLength(1)),
  memory: z.record(z.string(), positive),
  placement: z.record(z.string(), z.enum(["own", "pool"])),
});

export const run = z.custom<Command["run"]>((value) => typeof value === "function");

export const text = z.string();

export const spec = z.object({
  name: text,
  usage: text,
  description: text,
});

export const commandModule = z.object({
  run,
  spec,
});

export const stateKey = z.string().check(z.minLength(1));

export const stateEntry = z.object({
  key: stateKey,
  value: z.unknown(),
});

export const rect = z.object({
  x: z.number(),
  y: z.number(),
  w: z.number(),
  h: z.number(),
});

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

export const savedDesk = z.object({
  workspace: z.int(),
  windows: z.array(placement),
});

export const running = z.object({
  pid: z.int(),
  cwd: z.string(),
  window: z.exactOptional(z.string()),
});

export const processList = z.object({ processes: z.array(running) });

export const transcripts = z.record(z.string(), z.string());
