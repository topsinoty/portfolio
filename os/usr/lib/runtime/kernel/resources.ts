import type { Cancel, Client, Handle, Permission, Provider } from "~/usr/lib/runtime/kernel/types";
import type { KernelMachine, Revoked } from "~/usr/lib/runtime/kernel/client";
import type { Logger } from "~/usr/lib/runtime/core";

const cleanupFailure = "A provider failed to close a resource.";

export function createResources(
  machine: KernelMachine,
  logger: Logger,
  permission: Permission | undefined,
  notify: (pid: number) => void,
) {
  const providers = new Map<string, Provider>();
  const handles = new Map<number, Handle>();

  function safely(close: Cancel) {
    try {
      close();
    } catch {
      logger.warn(cleanupFailure);
    }
  }

  function revoke({ handles: revoked, names }: Revoked) {
    for (const name of names) {
      providers.delete(name);
    }

    for (const id of revoked) {
      const current = handles.get(id);

      if (current) {
        safely(() => {
          current.close();
        });
      }
    }
  }

  function provide(provider: Provider, owner = 1): Cancel {
    machine.provide(provider, owner);
    providers.set(provider.name, provider);

    return () => {
      if (providers.get(provider.name) === provider) {
        revoke(machine.withdraw(provider.name));
      }
    };
  }

  function lease(id: number, pid: number, raw: Handle) {
    const subscriptions = new Set<Cancel>();

    function validate() {
      if (!machine.valid(id)) {
        throw new Error("CANCELLED");
      }
    }

    const handle: Handle = {
      async call(method, parameters) {
        validate();
        const result = await raw.call(method, parameters);

        validate();

        return result;
      },
      on(event, listener) {
        validate();

        const cancel = raw.on(event, (value) => {
          if (machine.valid(id)) {
            listener(value);
          }
        });

        subscriptions.add(cancel);

        return () => {
          if (subscriptions.delete(cancel)) {
            cancel();
          }
        };
      },
      close() {
        if (!handles.delete(id)) {
          return;
        }

        machine.close(id);

        for (const cancel of subscriptions) {
          safely(cancel);
        }

        subscriptions.clear();

        try {
          raw.close();
        } finally {
          notify(pid);
        }
      },
    };

    handles.set(id, handle);
    notify(pid);

    return handle;
  }

  async function request(client: Client, name: string, reason = ""): Promise<Handle> {
    const { pid } = client;
    const provider = providers.get(name);
    const consent = provider?.access === "ask" ? permission : undefined;

    const reservation = machine.reserve(
      pid,
      name,
      reason,
      consent?.focused(pid) ?? false,
      consent?.activated(pid) ?? false,
    );

    const { id } = reservation;

    try {
      if (!provider) {
        throw new Error("NOT_FOUND");
      }

      if (consent) {
        const allowed = await consent.confirm(client, provider, reservation.reason);

        machine.confirm(id, allowed, consent.focused(pid));
      }

      const raw = await provider.open(client);

      try {
        machine.activate(id);
      } catch (error) {
        safely(() => {
          raw.close();
        });

        throw error;
      }

      return lease(id, pid, raw);
    } catch (error) {
      if (error instanceof Error && error.name === "NotAllowedError") {
        machine.deny(id);
        throw new Error("PERMISSION_DENIED", { cause: error });
      }

      machine.close(id);
      throw error;
    }
  }

  return {
    request,
    provide,
    release(pid: number) {
      revoke(machine.release(pid));
    },
  };
}
