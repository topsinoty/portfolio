import {
  compareNames,
  createFs,
  createOverlay,
  memoryBase,
  type DirectoryEntry,
  type Edit,
  type FileSystem,
} from '../../fs/src/index.ts';
import {
  canonicalBytes,
  encode,
  isWithin,
  nameOf,
  normalize,
  parentOf,
} from '../../foundation/src/index.ts';
import type { Mount, Registration, SystemState } from './types.ts';
const generated = ['/proc', '/sys', '/dev', '/var/log'];
const privatePaths = ['/home/visitor', '/usr/src'];
function liveFiles(state: SystemState, logs: readonly string[]): FileSystem {
  const files = new Map<string, Uint8Array>();
  for (const process of state.processes) {
    const prefix = '/proc/' + String(process.pid) + '/';
    files.set(prefix + 'cmdline', encode([process.name, ...process.args].join(' ')));
    files.set(prefix + 'status', canonicalBytes(process));
    files.set(
      prefix + 'caps',
      canonicalBytes({
        handles: process.handles,
        timers: process.timers,
        ...(process.window && { window: process.window }),
      }),
    );
  }
  for (const item of state.interfaces) {
    files.set('/sys/interfaces/' + item.name, canonicalBytes(item));
  }
  for (const device of state.devices) {
    files.set('/dev/' + device.name, canonicalBytes(device));
  }
  files.set('/dev/null', new Uint8Array());
  files.set('/var/log/system.log', encode(logs.join('\n')));
  return createOverlay(memoryBase(files, ['/sys/interfaces', '/proc']), { readOnly: true });
}
function isGenerated(path: string) {
  return generated.some((root) => isWithin(path, root));
}
function absolute(path: string) {
  if (!path.startsWith('/')) {
    throw new Error('INVALID_PATH');
  }
  return normalize(path);
}
function allowed(path: string, roots: readonly string[]) {
  if (roots.every((root) => !isWithin(path, root))) {
    throw new Error('PERMISSION_DENIED');
  }
}
function mapEdit(edit: Edit, convert: (path: string) => string): Edit {
  const path = convert(edit.path);
  return edit.type === 'rename' ? { ...edit, path, to: convert(edit.to) } : { ...edit, path };
}
interface Target {
  readonly adapter: FileSystem;
  readonly path: string;
}
function childMounts(path: string, entries: DirectoryEntry[], mounts: Mount[]) {
  const names = new Map(entries.map((entry) => [entry.name, entry]));
  for (const mount of mounts) {
    if (mount.path === '/' || parentOf(mount.path) !== path) {
      continue;
    }

    const name = nameOf(mount.path);
    names.set(name, { name, type: 'directory', size: 0 });
  }
  return names.values().toArray().toSorted(compareNames);
}
export function createMounts(root: FileSystem = createFs(), snapshot: () => SystemState) {
  const custom = new Map<string, FileSystem>();
  const logs: string[] = [];
  function log(text: string) {
    logs.push(text);
    if (logs.length > 1000) {
      logs.shift();
    }
  }
  function mounts(): Mount[] {
    const status = root.status();
    const entries: Mount[] = [
      {
        path: '/',
        source: 'release + ' + status.backend,
        writable: !status.readOnly,
        exportable: true,
      },
    ];
    for (const path of privatePaths) {
      entries.push({ path, source: status.backend, writable: !status.readOnly, exportable: false });
    }
    for (const path of generated) {
      entries.push({
        path,
        source: path === '/var/log' ? 'tab' : 'kernel',
        writable: false,
        exportable: false,
      });
    }
    for (const [path, adapter] of custom) {
      const { backend, readOnly } = adapter.status();
      entries.push({ path, source: backend, writable: !readOnly, exportable: false });
    }
    return entries;
  }
  function mount(key: string, adapter: FileSystem) {
    const path = absolute(key);
    if (
      path === '/' ||
      isGenerated(path) ||
      custom.has(path) ||
      generated.some((item) => isWithin(item, path))
    ) {
      throw new Error('CONFLICT');
    }
    custom.set(path, adapter);
  }
  function resolve(path: string): Target {
    if (isGenerated(path)) {
      return { adapter: liveFiles(snapshot(), logs), path };
    }
    let prefix = '';
    let adapter = root;
    for (const [key, value] of custom) {
      if (!(isWithin(path, key) && key.length > prefix.length)) {
        continue;
      }

      prefix = key;
      adapter = value;
    }
    return { adapter, path: path.slice(prefix.length) || '/' };
  }
  function scope(program: Registration, signal: AbortSignal): FileSystem {
    const read = program.read ?? [];
    const write = program.write ?? [];
    function live() {
      if (signal.aborted) {
        throw new Error('CANCELLED');
      }
    }
    function get(path: string) {
      live();
      const key = absolute(path);
      allowed(key, read);
      return resolve(key);
    }
    function writable(key: string) {
      live();
      const path = absolute(key);
      allowed(path, write);
      if (isGenerated(path) || mounts().some((item) => isWithin(item.path, path))) {
        throw new Error('READ_ONLY');
      }
      return resolve(path);
    }
    async function commit(revision: number, edits: readonly Edit[]): Promise<number> {
      live();
      const [first] = edits;
      if (!first) {
        return root.status().revision;
      }
      const { adapter } = writable(first.path);
      function convert(path: string) {
        const target = writable(path);
        if (target.adapter !== adapter) {
          throw new Error('CONFLICT');
        }
        return target.path;
      }
      const normalized = edits.map((edit) => mapEdit(edit, convert));
      return adapter.commit(revision, normalized);
    }
    async function single(edit: Edit) {
      const { adapter } = writable(edit.path);
      return commit(adapter.status().revision, [edit]);
    }
    return {
      status() {
        live();
        return root.status();
      },
      async read(path) {
        const target = get(path);
        const value = await target.adapter.read(target.path);
        live();
        return value;
      },
      async stat(path) {
        const target = get(path);
        return target.adapter.stat(target.path);
      },
      async list(path) {
        const target = get(path);
        const entries = await target.adapter.list(target.path);
        live();
        return childMounts(absolute(path), entries, mounts());
      },
      write: (path, value) => single({ type: 'write', path, value }),
      mkdir: (path) => single({ type: 'mkdir', path }),
      remove: (path) => single({ type: 'remove', path }),
      rename: (path, to) => single({ type: 'rename', path, to }),
      commit,
      async snapshot(revision, shouldInclude = () => true) {
        live();
        const files = await root.snapshot(
          revision,
          (path) =>
            !isGenerated(path) &&
            resolve(path).adapter === root &&
            read.some((key) => isWithin(path, key)) &&
            shouldInclude(path),
        );
        live();
        return files;
      },
    };
  }
  return { mounts, mount, scope, log };
}
