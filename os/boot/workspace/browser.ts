import { hasSavedStore, rememberStore, selectStore, writerLock } from "~/boot/workspace/stores";
import { connectWorkspace } from "~/boot/workspace/record";
import type { WorkspaceBase, StoragePlatform } from "~/boot/workspace/types";

async function freeBytes(): Promise<number | undefined> {
  try {
    const { usage, quota } = await navigator.storage.estimate();

    return usage === undefined || quota === undefined ? undefined : Math.max(0, quota - usage);
  } catch {
    return undefined;
  }
}

export function browserStorage(note: (line: string) => void): StoragePlatform {
  return {
    hasSavedStore,
    rememberStore,
    writerLock,
    freeBytes,
    selectStore: async () => selectStore(note),
    now: Date.now,
    id: () => crypto.randomUUID(),
    canLock: () => "locks" in navigator,
    onLeave(close) {
      addEventListener("pagehide", close, { once: true });

      return () => {
        removeEventListener("pagehide", close);
      };
    },
  };
}

export function openWorkspace(base: WorkspaceBase, note: (line: string) => void) {
  return connectWorkspace(base, browserStorage(note));
}
