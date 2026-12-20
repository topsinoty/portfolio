import * as z from "zod/mini";
import {
  service,
  type Kernel,
  type Client,
  type Cancel,
} from "../../../../packages/kernel/src/index.ts";
import {
  commandRegistration,
  type Command,
  type Binding,
} from "../../../../packages/shell/src/index.ts";
import * as core from "../../../bin/index.ts";
import * as general from "../../bin/index.ts";
import * as site from "../../local/bin/index.ts";

export interface Action {
  readonly name: string;
  readonly args: ReadonlyArray<string>;
  readonly cwd: string;
}
export interface ActionResult {
  readonly code: number;
  readonly output?: string;
  readonly error?: string;
}
export interface CommandHost {
  execute(action: Action, client: Client): ActionResult | Promise<ActionResult>;
}
export interface CommandRegistry {
  readonly commands: () => ReadonlyArray<Binding>;
  add(binding: Binding, command: Command): Cancel;
  dispose(): void;
}

const request = z.strictObject({
  name: z.string(),
  args: z.array(z.string()),
  cwd: z._default(z.string(), "/home/visitor"),
});

const provider = {
  version: "0.1.0",
  provider: "distribution",
};

export function distributionCommands() {
  const entries = new Map<Binding, Command>();

  function directory(path: string, commands: Readonly<Record<string, Command>>) {
    for (const command of Object.values(commands)) {
      const { spec } = command;

      entries.set(
        {
          ...spec,
          path: `${path}/${spec.name}.ts`,
          package: "distribution",
        },
        command,
      );
    }
  }

  directory("/bin", core);
  directory("/usr/bin", general);
  directory("/usr/local/bin", site);

  return entries;
}

function install(kernel: Kernel, host: CommandHost, bindings: Map<string, Binding>) {
  const session = service(
    {
      ...provider,
      name: "session@1",
      access: "system",
    },
    (method, input, client): unknown => {
      switch (method) {
        case "execute": {
          return host.execute(request.parse(input), client);
        }

        case "inspect": {
          return bindings.values().toArray();
        }

        default: {
          throw new Error("NOT_FOUND");
        }
      }
    },
  );

  const processes = service(
    {
      ...provider,
      name: "process@1",
      access: "system",
    },
    (method) => {
      if (method !== "snapshot") {
        throw new Error("NOT_FOUND");
      }

      return kernel.snapshot();
    },
  );

  return [kernel.provide(session), kernel.provide(processes)];
}

export function registerCommands(kernel: Kernel, host: CommandHost): CommandRegistry {
  const bindings = new Map<string, Binding>();
  const stops = new Set(install(kernel, host, bindings));

  function add(binding: Binding, command: Command) {
    if (bindings.has(binding.path)) {
      throw new Error("DUPLICATE_COMMAND");
    }

    const unregister = kernel.register(commandRegistration(binding, command));

    bindings.set(binding.path, binding);

    function remove() {
      if (!stops.delete(remove)) {
        return;
      }

      unregister();
      bindings.delete(binding.path);
    }

    stops.add(remove);

    return remove;
  }

  for (const [binding, command] of distributionCommands()) {
    add(binding, command);
  }

  return {
    add,
    commands: () => bindings.values().toArray(),
    dispose() {
      for (const stop of stops) {
        stop();
      }

      stops.clear();
    },
  };
}
