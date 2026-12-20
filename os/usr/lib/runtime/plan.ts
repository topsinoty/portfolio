import * as z from "zod/mini";

const word = z.string().check(z.minLength(1));
const words = z.array(word);
const natural = z.int().check(z.minimum(0));
const optional = z.exactOptional(z.boolean());
const map = z.exactOptional(z.record(z.string(), z.string()));

const policy = z.object({
  interval: natural,
  deadline: natural,
  budget: natural,
  pool: z.exactOptional(word),
});

const grants = {
  canSpawn: optional,
  canManage: optional,
  canChdir: optional,
  read: z.exactOptional(words),
  write: z.exactOptional(words),
  uses: z.exactOptional(words),
};

const sources = z.array(z.string());

const command = z.object({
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

const program = z.object({
  ...grants,
  globals: z.exactOptional(words),
  path: word,
  name: word,
  package: word,
  version: word,
  memory: z.exactOptional(word),
  kind: z.enum(["session", "command", "window"]),
  policy,
  server: optional,
  driver: z.exactOptional(word),
  terminal: optional,
});

const service = z.object({
  name: word,
  version: word,
  provider: word,
  access: z.enum(["open", "system", "ask", "declared"]),
  methods: words,
});

export const plan = z.object({
  kernel: z.object({
    version: word,
    path: word,
    policy,
  }),
  commands: z.array(command),
  programs: z.array(program),
  services: z.array(service),
});

export type Plan = Readonly<z.infer<typeof plan>>;
export type Installed = Plan["programs"][number];
