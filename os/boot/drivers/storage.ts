import type { BootLog, Index, Manifest, Running } from "~/boot/types";
import { decode } from "~/lib/runtime/core";
import { indexSchema, manifestSchema } from "~/boot/schema";
import { openWorkspace } from "~/boot/workspace/browser";
import { httpBase } from "~/boot/workspace/http";
import { fetchBytes } from "~/boot/drivers/network";
import type { Base, FsStatus } from "~/lib/runtime/filesystem";
import type { Workspace } from "~/boot/workspace/types";
import type { Storage } from "~/lib/runtime/storage";

export type VolumeParts = Readonly<{
  base: Base;
  workspace: Workspace;
  manifest: Manifest;
}>;

export function browserVolume({ base, workspace, manifest }: VolumeParts) {
  const { persist, freeBytes } = workspace.options;

  function status(): FsStatus {
    const { backend = "memory", revision = 0, readOnly = false, reason } = workspace.options;
    const free = freeBytes?.();

    return {
      backend,
      revision,
      readOnly,
      ...(reason !== undefined && { reason }),
      ...(free !== undefined && { freeBytes: free }),
    };
  }

  const storage: Storage = {
    mount: () => ({
      manifest,
      status: status(),
      index: base.index,
      changes: workspace.options.changes ?? [],
    }),
    read: (path) => base.read(path),
    async save(expected, revision, changes) {
      if (!persist) {
        throw new Error("READ_ONLY");
      }

      await persist(expected, revision, changes);

      return freeBytes?.();
    },
  };

  return {
    storage,
    status,
  };
}

export type StorageParts = Readonly<{
  root: string;
  release: string;
  log: BootLog;
  undo: Running["undo"];
}>;

async function readJson(url: string) {
  const bytes = await fetchBytes(url);

  return {
    bytes: bytes.byteLength,
    value: JSON.parse(decode(bytes)),
  };
}

function mounted<T>(value: T | undefined): T {
  if (value === undefined) {
    throw new Error("NOT_MOUNTED");
  }

  return value;
}

export function storageDriver({ root, release, log, undo }: StorageParts): Storage {
  const state: { volume?: ReturnType<typeof browserVolume>; manifest?: Manifest; index?: Index } =
    {};

  async function readIndex() {
    const manifest = await readJson(`${root}/manifest.json`);
    const index = await readJson(`${root}/_os/index.json`);

    state.manifest = manifestSchema.parse(manifest.value);
    state.index = indexSchema.parse(index.value);

    return {
      bytes: manifest.bytes + index.bytes,
      detail: `${String(state.index.length)} files listed`,
    };
  }

  async function open() {
    const manifest = mounted(state.manifest);
    const index = mounted(state.index);

    const workspace = await openWorkspace(
      {
        baseRelease: release,
        baseCommit: manifest.commit,
      },
      (line) => {
        log.note(line);
      },
    );

    undo.push(() => {
      workspace.close();
    });

    const base = httpBase(index, async (path) => fetch(`${root}/_os${path}`));

    state.volume = browserVolume({
      base,
      workspace,
      manifest,
    });

    const status = state.volume.status();

    return { detail: status.readOnly ? `${status.backend}, read only` : status.backend };
  }

  return {
    async mount() {
      await log.step("Read the file index", readIndex);
      await log.step("Choose storage and mount the tree", open);

      return mounted(state.volume).storage.mount();
    },
    read: async (path) => mounted(state.volume).storage.read(path),
    save: async (...parameters) => mounted(state.volume).storage.save(...parameters),
  };
}
