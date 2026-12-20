import type { BootSettings } from "../../boot/types.ts";

export interface SystemEntry {
  boot(settings: BootSettings): Promise<void>;
}
