import { nodeFs } from "../../../packages/fs/node/index.ts";

export async function folder(directory: string): Promise<Map<string, Uint8Array>> {
  const fs = await nodeFs(directory);
  const snapshot = await fs.snapshot();

  return new Map(snapshot.entries());
}

export { siteInputs } from "../../usr/lib/site/inputs.ts";
