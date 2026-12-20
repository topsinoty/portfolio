import * as z from "zod/mini";
import {
  canonicalBytes,
  checked,
  decode,
  fingerprint,
  sequence,
} from "../../foundation/src/index.ts";
import { head, type Store, type StoragePlatform } from "./platform.ts";
import type { OverlayOptions, StoredChange } from "./types.ts";

function isHex(value: string): boolean {
  for (const character of value) {
    if (!"0123456789abcdef".includes(character)) {
      return false;
    }
  }

  return true;
}

const hash = z.string().check(z.length(64), z.refine(isHex));
const natural = z.int().check(z.minimum(0));

const recordSchema = z.strictObject({
  id: z.uuid(),
  baseRelease: hash,
  baseCommit: z.string().check(z.length(40), z.refine(isHex)),
  revision: natural,
  createdAt: natural,
  updatedAt: natural,
});

const changeSchema = z.union([
  z.strictObject({
    type: z.literal("write"),
    path: z.string(),
    size: natural,
    sha256: hash,
  }),
  z.strictObject({
    type: z.enum(["mkdir", "remove"]),
    path: z.string(),
  }),
]);

const stateSchema = z.strictObject({
  record: recordSchema,
  changes: z.array(changeSchema),
});

export type WorkspaceRecord = z.infer<typeof recordSchema>;
export type WorkspaceBase = Pick<WorkspaceRecord, "baseRelease" | "baseCommit">;
export interface Workspace {
  readonly options: OverlayOptions;
  record(): WorkspaceRecord;
  reset(base: WorkspaceBase): Promise<void>;
  close(): void;
}

function createRecord(base: WorkspaceBase, platform: StoragePlatform): WorkspaceRecord {
  const now = platform.now();

  return recordSchema.parse({
    ...base,
    id: platform.id(),
    revision: 0,
    createdAt: now,
    updatedAt: now,
  });
}

async function restore(store: Store, platform: StoragePlatform) {
  const bytes = await store.read(head);

  if (!bytes) {
    if (platform.hasSavedStore()) {
      throw new Error("Saved workspace is missing. Storage may have been cleared.");
    }

    return undefined;
  }

  const state = stateSchema.parse(JSON.parse(decode(bytes)));
  const changes: Array<StoredChange> = [];
  const present = new Set<string>();

  await sequence(state.changes, async (change) => {
    if (change.type === "write") {
      const data = await store.read(change.sha256);

      if (!data) {
        throw new Error(`Missing saved bytes for ${change.path}`);
      }

      const value = await checked(data, change);

      present.add(change.sha256);

      changes.push({
        value,
        type: "write",
        path: change.path,
      });
    } else {
      changes.push(change);
    }
  });

  return {
    changes,
    present,
    record: state.record,
  };
}

async function save(
  store: Store,
  record: WorkspaceRecord,
  changes: ReadonlyArray<StoredChange>,
  present: Set<string>,
) {
  const index: Array<z.infer<typeof changeSchema>> = [];

  await sequence(changes, async (change) => {
    if (change.type !== "write") {
      index.push(change);

      return;
    }

    const info = await fingerprint(change.value);

    if (!present.has(info.sha256)) {
      await store.write(info.sha256, change.value);
      present.add(info.sha256);
    }

    index.push({
      type: "write",
      path: change.path,
      ...info,
    });
  });

  await store.write(
    head,
    canonicalBytes({
      record,
      changes: index,
    }),
  );
}

function temporary(base: WorkspaceBase, platform: StoragePlatform): Workspace {
  let record = createRecord(base, platform);

  return {
    options: {
      backend: "memory",
      reason: "Memory only. Export before leaving.",
      persist(_expected, revision) {
        record = {
          ...record,
          revision,
          updatedAt: platform.now(),
        };

        return Promise.resolve();
      },
    },
    record: () => ({ ...record }),
    reset(next) {
      record = createRecord(next, platform);

      return Promise.resolve();
    },
    close: () => undefined,
  };
}

async function persistent(
  platform: StoragePlatform,
  store: Store,
  base: WorkspaceBase,
  release: (() => void) | undefined,
): Promise<Workspace> {
  const saved = await restore(store, platform);
  const isReadOnly = !release;

  if (!saved && isReadOnly) {
    throw new Error("Another tab is starting this workspace. Try again shortly.");
  }

  let record = saved?.record ?? createRecord(base, platform);
  const present = saved?.present ?? new Set<string>();

  if (!saved) {
    await save(store, record, [], present);
  }

  if (release) {
    platform.rememberStore(store);
  }

  let free = await platform.freeBytes();
  let isClosed = false;

  function finishIfClosed() {
    if (isClosed) {
      finish();
    }
  }

  let isSaving = false;

  function finish() {
    store.close();
    release?.();
  }

  function close() {
    if (isClosed) {
      return;
    }

    isClosed = true;
    unsubscribe();

    if (!isSaving) {
      finish();
    }
  }

  async function publish(next: WorkspaceRecord, changes: ReadonlyArray<StoredChange>) {
    if (isReadOnly || isClosed) {
      throw new Error("READ_ONLY");
    }

    if (isSaving) {
      throw new Error("REVISION_LOCKED");
    }

    isSaving = true;

    try {
      await save(store, next, changes, present);
      record = next;
      free = await platform.freeBytes();
    } finally {
      isSaving = false;
      finishIfClosed();
    }
  }

  const unsubscribe = platform.onLeave(close);

  return {
    close,
    options: {
      backend: store.backend,
      readOnly: isReadOnly,
      ...(isReadOnly && {
        reason: "Another tab is editing this workspace. Close it and reopen to make changes.",
      }),
      revision: record.revision,
      changes: saved?.changes ?? [],
      freeBytes: () => free,
      async persist(expected, revision, changes) {
        if (expected !== record.revision) {
          throw new Error("REVISION_CONFLICT");
        }

        await publish(
          {
            ...record,
            revision,
            updatedAt: platform.now(),
          },
          changes,
        );
      },
    },
    record: () => ({ ...record }),
    async reset(next) {
      await publish(createRecord(next, platform), []);
      close();
    },
  };
}

export async function connectWorkspace(
  base: WorkspaceBase,
  platform: StoragePlatform,
): Promise<Workspace> {
  if (!platform.canLock()) {
    return temporary(base, platform);
  }

  const release = await platform.writerLock();
  let store: Store | undefined;

  try {
    store = await platform.selectStore();

    if (!store) {
      release?.();

      return temporary(base, platform);
    }

    return await persistent(platform, store, base, release);
  } catch (error) {
    store?.close();
    release?.();
    throw error;
  }
}
