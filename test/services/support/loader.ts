import * as z from "zod/mini";
import { called, ok, refused } from "./service.ts";
import { store } from "./store.ts";

const bytes = z.object({ artifact: z.string() });
const named = z.object({ module: z.string() });

function role(name: string) {
  return { service: `demo#${name}`, version: "1", pin: `sha256:${name}` };
}

export function manifest(name: string, imports: ReadonlyArray<string> = []) {
  return {
    name,
    version: "1.0.0",
    profile: "browser-component",
    imagePin: `sha256:image-${name}`,
    imports: imports.map((alias) => ({ alias, contract: role(alias), optional: false })),
    exports: [role(name)],
    needs: [],
    limits: { memoryBytes: 1, threads: 1, outstandingCalls: 1 },
  };
}

export function loader() {
  const { stored, ...storage } = store();
  const verified = new Map<string, ReturnType<typeof manifest>>();
  const staged = new Set<string>();
  const live = new Set<string>();
  const approved = new Set<string>();

  function find(value: unknown) {
    const found = verified.get(bytes.parse(value).artifact);

    return found && { module: `sha256:${found.name}`, manifest: found };
  }

  return {
    stored,
    verified,
    staged,
    live,
    approved,
    artifact: (name: string, imports: ReadonlyArray<string> = []) => {
      const artifact = new TextEncoder().encode(`${name} `.repeat(1000)).toBase64();

      verified.set(artifact, manifest(name, imports));

      return { artifact };
    },
    imports: {
      ...called("os.program#Program"),
      ...storage,
      Inspect: (value: unknown) => {
        const found = find(value);

        return found ? ok(found) : refused("INVALID");
      },
      Load: (value: unknown) => {
        const found = find(value);

        if (!found) {
          return refused("INVALID");
        }

        staged.add(found.module);

        return ok({ module: found.module });
      },
      Approve: (value: unknown) => {
        const { module } = named.parse(value);

        if (!staged.has(module)) {
          return refused("MISSING");
        }

        approved.add(module);

        return ok();
      },
      Activate: (value: unknown) => {
        const { module } = named.parse(value);
        const found = verified.values().find(({ name }) => `sha256:${name}` === module);
        const isLinked = found?.imports.every(({ alias }) => live.has(`sha256:${alias}`));

        if (!isLinked || !staged.has(module)) {
          return refused("MISSING");
        }

        live.add(module);

        return ok({ instance: `instance:${module}` });
      },
      Unload: (value: unknown) => {
        const { module } = named.parse(value);

        if (live.has(module)) {
          return refused("BUSY");
        }

        return staged.delete(module) ? ok() : refused("MISSING");
      },
    },
  };
}
