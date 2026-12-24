import { word, words, optional, policy, command, service } from "~/lib/runtime/schema";
import * as z from "zod/mini";

const grants = {
  canSpawn: optional,
  canManage: optional,
  canChdir: optional,
  read: z.exactOptional(words),
  write: z.exactOptional(words),
  uses: z.exactOptional(words),
};

export const program = z.object({
  ...grants,
  path: word,
  name: word,
  package: word,
  version: word,
  memory: z.exactOptional(word),
  kind: z.enum(["session", "command", "window"]),
  policy,
  terminal: optional,
});

export const plan = z.object({
  kernel: z.object({
    version: word,
    path: word,
    policy,
  }),
  layout: z.object({
    root: word,
    configDir: word,
    stateDir: word,
    appsDir: word,
    user: word,
  }),
  commands: z.array(command),
  programs: z.array(program),
  services: z.array(service),
});
