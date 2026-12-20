import { createLogBuffer, type Logger } from "../../foundation/src/index.ts";
import { hasSavedStore, rememberStore, selectStore, writerLock } from "./stores.ts";
import { connectWorkspace, type WorkspaceBase } from "./workspace.ts";
import type { StoragePlatform } from "./platform.ts";

async function freeBytes(): Promise<number | undefined> {
  try {
    const { usage, quota } = await navigator.storage.estimate();

    return usage === undefined || quota === undefined ? undefined : Math.max(0, quota - usage);
  } catch {
    return undefined;
  }
}

export function browserStorage(logger: Logger): StoragePlatform {
  return {
    hasSavedStore,
    rememberStore,
    writerLock,
    freeBytes,
    selectStore: () => selectStore(logger),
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

export function openWorkspace(base: WorkspaceBase, logger: Logger = createLogBuffer().logger) {
  return connectWorkspace(base, browserStorage(logger));
}
