import * as z from "zod/mini";
import type { Command } from "~/usr/lib/command";

export const word = z.string().check(z.minLength(1));

export const words = z.array(word);

export const natural = z.int().check(z.minimum(0));

export const optional = z.exactOptional(z.boolean());

export function providerModule<Create>() {
  return z.object({ create: z.custom<Create>((value) => typeof value === "function") });
}

export const map = z.exactOptional(z.record(z.string(), z.string()));

export const policy = z.object({
  interval: natural,
  deadline: natural,
  budget: natural,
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

const callable = z.custom<(value: unknown) => unknown>((value) => typeof value === "function");

export const appModule = z.object({ create: callable });

export const appInstance = z.object({ step: callable });

const write = z.strictObject({ text: z.string() });
const exit = z.strictObject({ code: z.int() });

const call = z.strictObject({
  id: z.int(),
  interface: z.string(),
  method: z.string(),
  args: z.unknown(),
});

const effect = z.union([
  z.strictObject({ write }),
  z.strictObject({ exit }),
  z.strictObject({ call }),
]);

export const appEffects = z.array(effect);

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
