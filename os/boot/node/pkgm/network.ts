import { mkdir, readFile, writeFile } from "node:fs/promises";
import { checked } from "~/lib/runtime/core";
import { install, type ArtifactSource, type CatalogEntry, type Lock } from "~/lib/runtime/pkgm";
import { runnable } from "~/lib/runtime/install";
import { nodeTranspiler } from "~/boot/node/pkgm/transpiler";

const installed = "node_modules/@packages";

export async function download(address: string): Promise<Response> {
  const response = await fetch(address);

  if (!response.ok) {
    throw new Error(`${address}: ${String(response.status)}`);
  }

  return response;
}

const network: ArtifactSource = {
  async download(item) {
    try {
      return new Response(
        await checked(await readFile(`${installed}/${item.id}/package.zip`), item),
      );
    } catch {
      return download(item.url);
    }
  },
};

export async function installPackages(
  locks: ReadonlyArray<Lock>,
  archive: Map<string, Uint8Array>,
  external: ReadonlyArray<CatalogEntry>,
) {
  for (const lock of locks) {
    const { artifacts } = await install(lock, archive, network);

    for (const [hash, bytes] of artifacts) {
      archive.set(hash, bytes);
    }
  }

  await Promise.all(
    external.map(async (item) => {
      const bytes = archive.get(item.sha256);

      if (!bytes) {
        return;
      }

      await mkdir(`${installed}/${item.id}`, { recursive: true });
      await writeFile(`${installed}/${item.id}/package.zip`, bytes);

      await writeFile(
        `${installed}/${item.id}/index.js`,
        await runnable(item, bytes, { transpiler: nodeTranspiler }),
      );
    }),
  );
}
