import * as z from "zod/mini";
import { parse } from "smol-toml";
import type { WatchPolicy } from "../../../../packages/core/src/index.ts";

const positive = z.int().check(z.minimum(1));

const hosts = z.strictObject({
  interval_ms: positive,
  deadline_ms: positive,
  memory_mb: positive,
  pool: z.string().check(z.minLength(1)),
  memory: z.record(z.string(), positive),
  placement: z.record(z.string(), z.enum(["own", "pool"])),
});

export function hostPolicy(source: string) {
  const values = hosts.parse(parse(source)["hosts"]);

  if (values.deadline_ms + values.interval_ms > 5000) {
    throw new Error("HOST_DEADLINE");
  }

  function policyFor(name: string): WatchPolicy {
    return {
      interval: values.interval_ms,
      deadline: values.deadline_ms,
      budget: (values.memory[name] ?? values.memory_mb) * 1024 * 1024,
    };
  }

  return {
    kernel: policyFor("kernel"),
    program(name: string) {
      return policyFor(name);
    },
    command(name: string) {
      const pool = values.placement[name] === "own" ? undefined : values.pool;

      return {
        ...policyFor(pool ?? name),
        ...(pool && { pool }),
      };
    },
  };
}
