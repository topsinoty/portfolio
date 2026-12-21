import { hosts } from "~/usr/lib/runtime/schema";
import { parse } from "smol-toml";
import type { WatchPolicy } from "@packages/core";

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
      const pool = values.placement[name] === "own" ? undefined : values.program_pool;

      return {
        ...policyFor(pool ?? name),
        ...(pool && { pool }),
      };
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
