import * as z from "zod/mini";
import { ok, refused } from "./service.ts";

const targeted = z.object({ target: z.string() });
const process = z.object({ process: z.string() });

export const role = { service: "os.files#Files", version: "0.5.0", pin: "sha256:files" };

export function processes(caller: string, state = "ACTIVE") {
  const origin = { process: caller, module: "m1", tick: 0, roles: [role.service] };
  const states = new Map([[caller, state]]);
  const ends = new Map<string, string>();
  const cleanup = { isStuck: false };

  return {
    origin,
    states,
    ends,
    cleanup,
    imports: {
      Origin: () => ok(origin),
      Inspect: (value: unknown) => {
        const found = states.get(targeted.parse(value).target);

        return found === undefined ? refused("MISSING") : ok({ state: found });
      },
      Suspend: (value: unknown) => {
        states.set(targeted.parse(value).target, "SUSPENDED");

        return ok();
      },
      Kill: (value: unknown) => {
        const target = process.parse(value).process;

        if (!cleanup.isStuck) {
          states.set(target, "TERMINATED");
          ends.set(target, "KILLED");
        }

        return ok();
      },
      Wait: (value: unknown) => {
        const end = ends.get(process.parse(value).process);

        return end === undefined ? refused("BUSY") : ok({ end });
      },
      Spawn: () => ok({ process: "files", thread: "t1" }),
      Record: () => ok(),
    },
  };
}
