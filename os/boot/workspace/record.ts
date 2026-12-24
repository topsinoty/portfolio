import { natural } from "~/boot/schema";
import type {
  WorkspaceRecord,
  WorkspaceBase,
  Workspace,
  Store,
  StoragePlatform,
} from "~/boot/workspace/types";
import * as z from "zod/mini";
import type { StoredChange } from "~/lib/runtime/filesystem";
import { canonicalBytes, decode } from "~/lib/runtime/core";
import { head } from "~/boot/workspace/stores";

function isHex(value: string): boolean {
  for (const character of value) {
    if (!"0123456789abcdef".includes(character)) {
      return false;
    }
  }

  return true;
}

export const recordSchema = z.strictObject({
  id: z.uuid(),
  baseRelease: z.string(),
  baseCommit: z.string().check(z.length(40), z.refine(isHex)),
  revision: natural,
  createdAt: natural,
  updatedAt: natural,
});

const changeSchema = z.union([
  z.strictObject({
    type: z.literal("write"),
    path: z.string(),
    blob: z.string(),
  }),
  z.strictObject({
    type: z.enum(["mkdir", "remove"]),
    path: z.string(),
  }),
]);

function isSame(left: Uint8Array, right: Uint8Array) {
  return left.length === right.length && left.every((byte, place) => byte === right[place]);
}

type Saved = Map<string, Readonly<{ value: Uint8Array; blob: string }>>;

const stateSchema = z.strictObject({
  record: recordSchema,
  changes: z.array(changeSchema),
});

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
  const saved: Saved = new Map();

  const changes = await Promise.all(
    state.changes.map(async (change): Promise<StoredChange> => {
      if (change.type !== "write") {
        return change;
      }

      const data = await store.read(change.blob);

      if (!data) {
        throw new Error(`Missing saved bytes for ${change.path}`);
      }

      const value = new Uint8Array(data);

      saved.set(change.path, {
        value,
        blob: change.blob,
      });

      return {
        value,
        type: "write",
        path: change.path,
      };
    }),
  );

  return {
    changes,
    blobs: saved,
    record: state.record,
  };
}

async function save(
  store: Store,
  record: WorkspaceRecord,
  changes: ReadonlyArray<StoredChange>,
  saved: Saved,
  id: () => string,
) {
  const index: Array<z.infer<typeof changeSchema>> = [];

  for (const change of changes) {
    if (change.type === "write") {
      const known = saved.get(change.path);
      const blob = known && isSame(known.value, change.value) ? known.blob : id();

      if (blob !== known?.blob) {
        await store.write(blob, change.value);

        saved.set(change.path, {
          value: change.value,
          blob,
        });
      }

      index.push({
        type: "write",
        path: change.path,
        blob,
      });
    } else {
      index.push(change);
    }
  }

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
      reason: "Memory only. Changes are lost when the tab closes.",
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
  const blobs: Saved = saved?.blobs ?? new Map();

  if (!saved) {
    await save(store, record, [], blobs, () => platform.id());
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
      await save(store, next, changes, blobs, () => platform.id());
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
