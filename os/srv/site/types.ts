import type { BootSettings } from "~/boot/types";

export interface SystemEntry {
  boot(settings: BootSettings): Promise<void>;
}
