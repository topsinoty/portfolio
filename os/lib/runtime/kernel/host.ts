import type { ProgramHost, Launch, ProcessMethods } from "~/lib/runtime/kernel/types";
import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import type { FsStatus } from "~/lib/runtime/filesystem";
import { systemCalls } from "~/lib/runtime/kernel/channel";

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

          await channel.remote.start({
            pid,
            parentPid,
            args,
            cwd,
            env,
            status: fs.status(),
            ...(context.serve && { serve: context.serve }),
          });
        },
        async stop(reason) {
          isStopped = true;

          try {
            if (lease.release && !channel.signal.aborted) {
              await channel.remote.stop(reason);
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
