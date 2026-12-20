import * as z from "zod/mini";
import { link, type Link } from "../../../../packages/core/src/index.ts";
import {
  createOverlay,
  fileMethods,
  type FsAdapter,
  type Base,
} from "../../../../packages/fs/src/index.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import { isSiteInput } from "../site/inputs.ts";
import type { Endpoint, FilesystemSession } from "./ports.ts";
import type { Storage, Volume } from "./storage.ts";

async function original(base: Base) {
  const keys = base.index.filter((item) => isSiteInput(item.path));

  const entries = await Promise.all(
    keys.map(async ({ path }): Promise<[string, Uint8Array]> => [path, await base.read(path)]),
  );

  return new Map(entries);
}

function releaseMethods(
  volume: Volume,
  fs: FsAdapter,
  base: Base,
  storage: Link<Storage>,
): Endpoint {
  const { manifest, options } = volume;
  const paths = new Set(base.index.map((item) => item.path));

  return {
    invoke(name, method, parameters) {
      switch (`${name}.${method}`) {
        case "workspace@1.status": {
          return {
            ...fs.status(),
            baseRelease: manifest.releaseId,
            changes: fs.changes().length,
          };
        }

        case "release@1.options": {
          return options;
        }

        case "release@1.manifest": {
          return manifest;
        }

        case "release@1.original": {
          return original(base);
        }

        case "release@1.staged": {
          return storage.call("staged");
        }

        case "release@1.read": {
          const path = z.string().parse(parameters);

          return paths.has(path) ? base.read(path) : undefined;
        }

        case "release@1.changes": {
          return {
            baseRelease: manifest.releaseId,
            baseCommit: manifest.commit,
            revision: fs.status().revision,
            changes: fs.changes(),
          };
        }

        default: {
          throw new Error("NOT_FOUND");
        }
      }
    },
  };
}

async function mount(system: Link<FilesystemSession>, storage: Link<Storage>, home: string) {
  const volume = await storage.call("mount");
  const { index, status, changes } = volume;

  const base: Base = {
    index,
    directories: [home],
    read: (path) => storage.call("read", path),
  };

  let free = status.freeBytes;

  const fs = createOverlay(base, {
    ...status,
    changes,
    freeBytes: () => free,
    async persist(expected, revision, items) {
      free = await storage.call("save", expected, revision, items);
    },
  });

  const api = fileMethods(fs);

  function mutation<P extends Array<unknown>>(edit: (...parameters: P) => Promise<number>) {
    return async (...parameters: P) => {
      try {
        return await edit(...parameters);
      } finally {
        system.send("changed", fs.status());
      }
    };
  }

  const files = {
    ...api,
    write: mutation(api.write),
    commit: mutation(api.commit),
    mkdir: mutation(api.mkdir),
    rename: mutation(api.rename),
    remove: mutation(api.remove),
  };

  system.expose({
    ...files,
    ...releaseMethods(volume, fs, base, storage),
    connect(client: MessagePort) {
      link(client).expose({
        ...files,
        changes: () => fs.changes(),
      });
    },
  });

  system.send("changed", fs.status());
}

export function start(port: MessagePort, services: MessagePort) {
  const system = link<FilesystemSession>(services);
  let storage: Link<Storage> | undefined;

  serveProgram(port, {
    async start(context) {
      storage = link<Storage>(await system.call("driver"));
      await mount(system, storage, context.env["HOME"] ?? "/");
      context.ready();
    },
    stop() {
      storage?.close();
      system.close();
    },
  });
}
