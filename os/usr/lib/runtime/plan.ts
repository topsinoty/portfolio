import { word, words, optional, policy, command, service } from "~/usr/lib/runtime/schema";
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
  server: optional,
  driver: z.exactOptional(word),
  provides: z.exactOptional(word),
  terminal: optional,
});

export const plan = z.object({
  kernel: z.object({
    version: word,
    path: word,
    policy,
  }),
  app: policy,
  commands: z.array(command),
  programs: z.array(program),
  services: z.array(service),
});
