import type { Logger } from "../../foundation/src/index.ts";

const cleanupFailure = "A provider failed to close a resource.";

import type {
  Cancel,
  Client,
  Device,
  Handle,
  InterfaceState,
  Permission,
  Provider,
  Registration,
} from "./types.ts";

export type Owner = Client &
  Readonly<{
    program: Registration;
    handles: Map<Handle, string>;
  }>;
type Service = Readonly<{
  provider: Provider;
  handles: Map<Handle, number>;
  ownerPid?: number;
}> & { isOpening: boolean };

function assertLive(client: Client): void {
  if (client.signal.aborted) {
    throw new Error("CANCELLED");
  }
}

function checkAccess(program: Registration, provider: Provider) {
  const { access, name } = provider;

  if (access === "system" && (!program.system || (program.uses && !program.uses.includes(name)))) {
    throw new Error("PERMISSION_DENIED");
  }

  if ((access === "ask" || access === "declared") && !program.uses?.includes(name)) {
    throw new Error("PERMISSION_DENIED");
  }
}

function checkProvider(provider: Provider, owner: Owner) {
  const prefix = provider.name.split("@", 1)[0] ?? "";

  if (
    !prefix.includes(".") ||
    prefix !== owner.package ||
    !["open", "declared"].includes(provider.access) ||
    provider.device
  ) {
    throw new Error("PERMISSION_DENIED");
  }

  assertLive(owner);
}

function lease(
  logger: Logger,
  owner: Owner,
  service: Service,
  raw: Handle,
  notify: (pid: number) => void,
): Handle {
  const name = service.provider.name;
  let isClosed = false;
  const subscriptions = new Set<Cancel>();

  function validate() {
    assertLive(owner);

    if (isClosed) {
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
        if (!isClosed && !owner.signal.aborted) {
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
      if (isClosed) {
        return;
      }

      isClosed = true;
      owner.handles.delete(handle);
      service.handles.delete(handle);

      for (const cancel of subscriptions) {
        try {
          cancel();
        } catch {
          logger.warn(cleanupFailure);
        }
      }

      subscriptions.clear();

      try {
        raw.close();
      } finally {
        notify(owner.pid);
      }
    },
  };

  owner.handles.set(handle, name);
  service.handles.set(handle, owner.pid);
  notify(owner.pid);

  return handle;
}

export function createResources(
  logger: Logger,
  permission: Permission | undefined,
  notify: (pid: number) => void,
) {
  const services = new Map<string, Service>();
  const denied = new Set<string>();

  function lookup(name: string): Service {
    const service = services.get(name);

    if (service) {
      return service;
    }

    const [id] = name.split("@", 1);

    for (const key of services.keys()) {
      if (key.split("@", 1)[0] === id) {
        throw new Error("INCOMPATIBLE");
      }
    }

    throw new Error("NOT_FOUND");
  }

  function provide(provider: Provider, owner?: Owner): Cancel {
    if (owner) {
      checkProvider(provider, owner);
    }

    if (services.has(provider.name)) {
      throw new Error("CONFLICT");
    }

    const service: Service = {
      provider,
      handles: new Map(),
      isOpening: false,
      ...(owner && { ownerPid: owner.pid }),
    };

    services.set(provider.name, service);

    return () => {
      if (services.get(provider.name) === service) {
        remove(service);
      }
    };
  }

  function remove(service: Service) {
    services.delete(service.provider.name);

    for (const handle of service.handles.keys()) {
      try {
        handle.close();
      } catch {
        logger.warn(cleanupFailure);
      }
    }
  }

  async function ask(owner: Owner, provider: Provider, reason: string) {
    const key = `${owner.package}:${provider.name}`;

    if (
      !permission ||
      denied.has(key) ||
      !permission.focused(owner.pid) ||
      !permission.activated(owner.pid)
    ) {
      throw new Error("PERMISSION_DENIED");
    }

    const allowed = await permission.confirm(owner, provider, reason.slice(0, 240));

    assertLive(owner);

    if (!allowed) {
      denied.add(key);
      throw new Error("PERMISSION_DENIED");
    }

    if (!permission.focused(owner.pid)) {
      throw new Error("PERMISSION_DENIED");
    }
  }

  async function request(owner: Owner, name: string, reason = ""): Promise<Handle> {
    assertLive(owner);
    const service = lookup(name);
    const { provider } = service;

    checkAccess(owner.program, provider);

    if (provider.exclusive && (service.isOpening || service.handles.size > 0)) {
      throw new Error("BUSY");
    }

    service.isOpening = true;

    try {
      if (provider.access === "ask") {
        await ask(owner, provider, reason);
      }

      assertLive(owner);
      const { pid, package: packageName, signal } = owner;

      const raw = await provider.open({
        pid,
        signal,
        name: owner.name,
        package: packageName,
      });

      if (signal.aborted || services.get(name) !== service) {
        raw.close();
        throw new Error("CANCELLED");
      }

      return lease(logger, owner, service, raw, notify);
    } catch (error) {
      if (error instanceof Error && error.name === "NotAllowedError") {
        denied.add(`${owner.package}:${name}`);
        throw new Error("PERMISSION_DENIED", { cause: error });
      }

      throw error;
    } finally {
      service.isOpening = false;
    }
  }

  function state() {
    const interfaces: Array<InterfaceState> = [];
    const devices: Array<Device> = [];

    for (const { provider, handles } of services.values()) {
      const { name, version, provider: id, access, device } = provider;
      const pids = [...new Set(handles.values())];

      interfaces.push({
        name,
        version,
        access,
        pids,
        provider: id,
      });

      if (device) {
        devices.push({
          pids,
          name: device,
        });
      }
    }

    return {
      interfaces,
      devices,
    };
  }

  function release(owner: Owner) {
    for (const handle of owner.handles.keys()) {
      try {
        handle.close();
      } catch {
        logger.warn(cleanupFailure);
      }
    }

    for (const service of services.values()) {
      if (service.ownerPid === owner.pid) {
        remove(service);
      }
    }
  }

  return {
    request,
    provide,
    state,
    release,
  };
}
