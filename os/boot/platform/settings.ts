import type * as z from "zod/mini";
import type { Policy } from "@contracts/boot";
import type { Contract } from "@contracts/types";

interface Release {
  contract: z.infer<typeof Contract>;
  interface: string;
  bundle: Uint8Array;
}

export interface Settings {
  profile: Uint8Array;
  policy: z.infer<typeof Policy>;
  releases: ReadonlyArray<Release>;
}
