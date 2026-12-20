import * as z from 'zod/mini';
import { canonicalBytes, checked, decode, fingerprint } from '../../foundation/src/index.ts';
import {
  hasSavedStore,
  head,
  rememberStore,
  selectStore,
  writerLock,
  type Store,
} from './stores.ts';
import type { OverlayOptions, StoredChange } from './types.ts';
function isHex(value: string): boolean {
  for (const character of value) {
    if (!'0123456789abcdef'.includes(character)) {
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
  z.strictObject({ type: z.literal('write'), path: z.string(), size: natural, sha256: hash }),
  z.strictObject({ type: z.enum(['mkdir', 'remove']), path: z.string() }),
]);
const stateSchema = z.strictObject({ record: recordSchema, changes: z.array(changeSchema) });
export type WorkspaceRecord = z.infer<typeof recordSchema>;
export type WorkspaceBase = Pick<WorkspaceRecord, 'baseRelease' | 'baseCommit'>;
export interface Workspace {
  readonly options: OverlayOptions;
  record(): WorkspaceRecord;
  reset(base: WorkspaceBase): Promise<void>;
  close(): void;
}
function createRecord(base: WorkspaceBase): WorkspaceRecord {
  const now = Date.now();
  return recordSchema.parse({
    ...base,
    id: crypto.randomUUID(),
    revision: 0,
    createdAt: now,
    updatedAt: now,
  });
}
async function restore(store: Store) {
  const bytes = await store.read(head);
  if (!bytes) {
    if (hasSavedStore()) {
      throw new Error('Saved workspace is missing. Storage may have been cleared.');
    }
    return;
  }
  const state = stateSchema.parse(JSON.parse(decode(bytes)));
  const changes: StoredChange[] = [];
  const present = new Set<string>();
  for (const change of state.changes) {
    if (change.type === 'write') {
      const data = await store.read(change.sha256);
      if (!data) {
        throw new Error('Missing saved bytes for ' + change.path);
      }
      const value = await checked(data, change);
      present.add(change.sha256);
      changes.push({ type: 'write', path: change.path, value });
    } else {
      changes.push(change);
    }
  }
  return { record: state.record, changes, present };
}
async function save(
  store: Store,
  record: WorkspaceRecord,
  changes: readonly StoredChange[],
  present: Set<string>,
) {
  const index: z.infer<typeof changeSchema>[] = [];
  for (const change of changes) {
    if (change.type !== 'write') {
      index.push(change);
      continue;
    }
    const info = await fingerprint(change.value);
    if (!present.has(info.sha256)) {
      await store.write(info.sha256, change.value);
      present.add(info.sha256);
    }
    index.push({ type: 'write', path: change.path, ...info });
  }
  await store.write(head, canonicalBytes({ record, changes: index }));
}
async function freeBytes(): Promise<number | undefined> {
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return usage === undefined || quota === undefined ? undefined : Math.max(0, quota - usage);
  } catch {
    return;
  }
}
function temporary(base: WorkspaceBase): Workspace {
  let record = createRecord(base);
  return {
    options: {
      backend: 'memory',
      reason: 'Memory only. Export before leaving.',
      persist(_expected, revision) {
        record = { ...record, revision, updatedAt: Date.now() };
        return Promise.resolve();
      },
    },
    record: () => ({ ...record }),
    reset(next) {
      record = createRecord(next);
      return Promise.resolve();
    },
    close() {
      /*
      Nothing persists.
      */
    },
  };
}
async function persistent(
  store: Store,
  base: WorkspaceBase,
  release: (() => void) | undefined,
): Promise<Workspace> {
  const saved = await restore(store);
  const isReadOnly = !release;
  if (!saved && isReadOnly) {
    throw new Error('Another tab is starting this workspace. Try again shortly.');
  }
  let record = saved?.record ?? createRecord(base);
  const present = saved?.present ?? new Set<string>();
  if (!saved) {
    await save(store, record, [], present);
  }
  if (release) {
    rememberStore(store);
  }
  let free = await freeBytes();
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
    globalThis.removeEventListener('pagehide', close);
    if (!isSaving) {
      finish();
    }
  }
  async function publish(next: WorkspaceRecord, changes: readonly StoredChange[]) {
    if (isReadOnly || isClosed) {
      throw new Error('READ_ONLY');
    }
    if (isSaving) {
      throw new Error('REVISION_LOCKED');
    }
    isSaving = true;
    try {
      await save(store, next, changes, present);
      record = next;
      free = await freeBytes();
    } finally {
      isSaving = false;
      finishIfClosed();
    }
  }
  globalThis.addEventListener('pagehide', close, { once: true });
  return {
    options: {
      backend: store.backend,
      readOnly: isReadOnly,
      ...(isReadOnly && {
        reason: 'Another tab is editing this workspace. Close it and reopen to make changes.',
      }),
      revision: record.revision,
      changes: saved?.changes ?? [],
      freeBytes: () => free,
      async persist(expected, revision, changes) {
        if (expected !== record.revision) {
          throw new Error('REVISION_CONFLICT');
        }
        await publish({ ...record, revision, updatedAt: Date.now() }, changes);
      },
    },
    record: () => ({ ...record }),
    async reset(next) {
      await publish(createRecord(next), []);
      close();
    },
    close,
  };
}
export async function openWorkspace(base: WorkspaceBase): Promise<Workspace> {
  if (!('locks' in navigator)) {
    return temporary(base);
  }
  const release = await writerLock();
  let store: Store | undefined;
  try {
    store = await selectStore();
    if (!store) {
      release?.();
      return temporary(base);
    }
    return await persistent(store, base, release);
  } catch (error) {
    store?.close();
    release?.();
    throw error;
  }
}
