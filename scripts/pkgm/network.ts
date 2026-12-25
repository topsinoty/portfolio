import { mkdir, readFile, writeFile } from "node:fs/promises";
import { install, type ArtifactSource, type CatalogEntry, type Lock } from "~/lib/runtime/pkgm";
import { runnable } from "~/lib/runtime/install";
import { nodeTranspiler } from "@scripts/pkgm/transpiler";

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
      return new Response(await readFile(`${installed}/${item.id}/component.wasm`));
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

    for (const [id, bytes] of artifacts) {
      archive.set(id, bytes);
    }
  }

  await Promise.all(
    external.map(async (item) => {
      const bytes = archive.get(item.id);

      if (!bytes) {
        return;
      }

      await mkdir(`${installed}/${item.id}`, { recursive: true });
      await writeFile(`${installed}/${item.id}/component.wasm`, bytes);

      await writeFile(
        `${installed}/${item.id}/index.js`,
        await runnable(bytes, { transpiler: nodeTranspiler }),
      );
    }),
  );
}
