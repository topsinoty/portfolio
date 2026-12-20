import type { z } from "zod";
import type { definition } from "./interfaces.ts";
import type { Files } from "../../core/src/index.ts";
import type { CatalogEntry } from "./schema.ts";

export type Installation = Readonly<{
  artifacts: Files;
  files: Files;
}>;

export interface ArtifactSource {
  download(item: CatalogEntry): Promise<Response>;
}

export type Definition = z.infer<typeof definition>;
