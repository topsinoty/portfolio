import type { CatalogEntry } from "./schema.ts";
import type { Files } from "@packages/core";

export type Installation = Readonly<{
  artifacts: Files;
  files: Files;
}>;

export interface ArtifactSource {
  download(item: CatalogEntry): Promise<Response>;
}
