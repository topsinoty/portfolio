export interface FsSnapshot {
  readonly revision: number;
  read(path: string): Uint8Array | undefined;
  entries(): readonly (readonly [string, Uint8Array])[];
}

export interface FsTransaction {
  readonly baseRevision: number;
  read(path: string): Uint8Array | undefined;
  write(path: string, value: Uint8Array): void;
  remove(path: string): void;
  commit(): Promise<number>;
}

export interface FsAdapter {
  begin(baseRevision?: number): Promise<FsTransaction>;
  snapshot(revision?: number): Promise<FsSnapshot>;
}

function copy(value: Uint8Array): Uint8Array {
  return new Uint8Array(value);
}

function isValidPath(path: string): boolean {
  return path.startsWith('/') && !path.includes('\0') && !path.split('/').includes('..');
}

export function createFs(initial: Readonly<Record<string, Uint8Array>> = {}): FsAdapter {
  type Store = Map<string, Uint8Array>;
  const revisions: Store[] = [
    new Map(Object.entries(initial).map(([path, value]) => [path, copy(value)])),
  ];
  let isLocked = false;

  const getStore = (revision: number): Store => {
    const store = revisions[revision];
    if (!store) {
      throw new Error('REVISION_NOT_FOUND');
    }
    return store;
  };

  const snapshot = (revision = revisions.length - 1): Promise<FsSnapshot> => {
    const source = getStore(revision);
    const frozen = new Map([...source].map(([path, value]) => [path, copy(value)]));
    return Promise.resolve({
      revision,
      read: (path) => frozen.get(path)?.slice(),
      entries: () => [...frozen].map(([path, value]): [string, Uint8Array] => [path, copy(value)]),
    });
  };

  return {
    begin(baseRevision = revisions.length - 1): Promise<FsTransaction> {
      const base = getStore(baseRevision);
      const working = new Map([...base].map(([path, value]) => [path, copy(value)]));
      return Promise.resolve({
        baseRevision,
        read: (path) => working.get(path)?.slice(),
        write(path, value) {
          if (!isValidPath(path)) {
            throw new Error('INVALID_PATH');
          }
          working.set(path, copy(value));
        },
        remove(path) {
          if (!isValidPath(path)) {
            throw new Error('INVALID_PATH');
          }
          working.delete(path);
        },
        commit() {
          if (isLocked) {
            return Promise.reject(new Error('REVISION_LOCKED'));
          }
          if (baseRevision !== revisions.length - 1) {
            return Promise.reject(new Error('REVISION_CONFLICT'));
          }
          isLocked = true;
          try {
            revisions.push(new Map([...working].map(([path, value]) => [path, copy(value)])));
            return Promise.resolve(revisions.length - 1);
          } finally {
            isLocked = false;
          }
        },
      });
    },
    snapshot,
  };
}
