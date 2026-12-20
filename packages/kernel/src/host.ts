import { link, type Link, type Fault } from "../../foundation/src/index.ts";
import type { FsStatus } from "../../fs/src/index.ts";
import { systemCalls, type ProcessMethods } from "./channel.ts";
import type { Program, Registration, ProgramContext } from "./types.ts";

export interface ProgramHost {
  create(registration: Registration, fail: (reason: Fault) => void): Program;
}

export function localProgramHost(): ProgramHost {
  return {
    create(registration) {
      if (!registration.create) {
        throw new Error("NO_PROGRAM_HOST");
      }

      return registration.create();
    },
  };
}

type Failure = Parameters<ProgramHost["create"]>[1];

export type Launch = Pick<ProgramContext, "pid" | "signal"> &
  Readonly<{
    registration: Registration;
    port: MessagePort;
    fail: Failure;
  }>;

export function portHost(launch: (request: Launch) => Promise<() => void>) {
  const processes = new Set<Link<ProcessMethods>>();

  const host: ProgramHost = {
    create(registration, fail) {
      const { port1, port2 } = new MessageChannel();
      const channel = link<ProcessMethods>(port1);
      const lease: { release?: () => void } = {};
      let isStopped = false;

      function dispose() {
        isStopped = true;
        processes.delete(channel);
        channel.close();
        lease.release?.();
        delete lease.release;
      }

      channel.signal.addEventListener(
        "abort",
        () => {
          if (!isStopped) {
            fail("crash");
          }
        },
        { once: true },
      );

      return {
        terminate: dispose,
        async start(context) {
          const { pid, parentPid, args, cwd, env, signal, fs } = context;

          channel.expose(systemCalls(context, channel));

          lease.release = await launch({
            pid,
            registration,
            signal,
            port: port2,
            fail(reason) {
              fail(reason);
              dispose();
            },
          });

          if (isStopped || signal.aborted) {
            dispose();

            return;
          }

          processes.add(channel);

          await channel.call("start", {
            pid,
            parentPid,
            args,
            cwd,
            env,
            status: fs.status(),
          });
        },
        async stop(reason) {
          isStopped = true;

          try {
            if (lease.release && !channel.signal.aborted) {
              await channel.call("stop", reason);
            }
          } finally {
            dispose();
          }
        },
      };
    },
  };

  return {
    host,
    revision(status: FsStatus) {
      for (const channel of processes) {
        channel.send("revision", status);
      }
    },
  };
}
