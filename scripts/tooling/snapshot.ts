import { nodeFs } from "../../packages/fs/node/index.ts";
import type { Files } from "../../packages/foundation/src/index.ts";

export async function folder(directory: string): Promise<Map<string, Uint8Array>> {
  const fs = await nodeFs(directory);
  const snapshot = await fs.snapshot();

  return new Map(snapshot.entries());
}

export function siteInputs(files: Files): Map<string, Uint8Array> {
  return new Map(
    [...files].filter(([path]) =>
      ["/srv/site/", "/usr/share/applications/", "/var/lib/site/"].some((prefix) =>
        path.startsWith(prefix),
      ),
    ),
  );
}
