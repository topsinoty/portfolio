import * as z from "zod/mini";
import type { SessionParts } from "~/boot/types";
import { modules, type AppRecord } from "~/boot/apps";
import { runWorker } from "~/boot/builder";
import { decode } from "~/usr/lib/runtime/core";
import { sourceAddress } from "~/usr/lib/runtime/pkgm";
import { entryOf, fetchPackage, type PackageIO } from "~/usr/lib/runtime/packages";

const failure = z.object({ failed: z.string() });

const success = z.object({
  sha256: z.string(),
  size: z.int(),
  encoded: z.instanceof(Uint8Array),
  imports: z.array(z.string()),
});

const compiled = z.union([failure, success]);

const usage =
  "Use pkgm install <id> <url> [version], pkgm update <id>, pkgm remove <id> or pkgm list";

function io(parts: SessionParts): PackageIO {
  return {
    download: async (address) => fetch(`/_relay?url=${encodeURIComponent(address)}`),
    definition: async (name) => decode(await parts.fs.read(`/usr/share/interfaces/${name}.toml`)),
  };
}

async function compile(parts: SessionParts, bytes: Uint8Array) {
  const { root, archive } = parts.packages;

  const message = {
    bytes,
    services: archive.services,
  };

  const result = compiled.parse(
    await runWorker(`${root}/compile-worker.js`, message, "Compile stopped"),
  );

  if ("failed" in result) {
    throw new Error(result.failed);
  }

  return result;
}

async function install(parts: SessionParts, id: string, source: AppRecord["source"]) {
  const address = sourceAddress(source);

  if (address === undefined) {
    throw new Error(`No release address for ${source.url}`);
  }

  const { entry, archive } = await fetchPackage(id, source, address, io(parts));
  const [command] = entry.commands;

  if (command === undefined || !entry.provides.includes("app@1")) {
    throw new Error(`${id} is not an app: it does not provide app@1`);
  }

  const { encoded, ...module } = await compile(parts, entryOf(entry, archive));

  await parts.fs.write(`${modules}/${module.sha256}`, encoded);

  await parts.packages.apps.add({
    id,
    command,
    source,
    version: entry.version,
    uses: entry.uses,
    module: {
      ...module,
      label: `${id}@${entry.version}`,
    },
  });

  return `Installed ${id} ${entry.version}. Type ${command} to run it.`;
}

function installed(parts: SessionParts, id = "") {
  const found = parts.packages.apps.list().find((app) => app.id === id);

  if (!found) {
    throw new Error(`${id || "That package"} is not installed. Type pkgm list.`);
  }

  return found;
}

export async function packageCommand(
  parts: SessionParts,
  [action = "", id = "", url = "", version = "latest"]: ReadonlyArray<string>,
): Promise<string> {
  const apps = parts.packages.apps.list();

  if (action === "install" && url) {
    return install(parts, id, {
      url,
      version,
    });
  }

  if (action === "update") {
    return install(parts, id, {
      ...installed(parts, id).source,
      version: "latest",
    });
  }

  if (action === "remove") {
    await parts.packages.apps.remove(installed(parts, id).id);

    return `Removed ${id}`;
  }

  if (action === "list") {
    return (
      apps.map((app) => `${app.id}\t${app.version}\t${app.command}`).join("\n") ||
      "Nothing installed"
    );
  }

  throw new Error(usage);
}
