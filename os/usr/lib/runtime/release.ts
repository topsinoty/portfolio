import {
  create,
  type ReleaseChange,
  type ChangeSet,
  type Collected,
  type Effect,
  type Manifest,
  type Message,
  type ReleaseOptions,
  type ReleaseParts,
  type SourceIdentity,
  type Verification,
  type WorkspaceChange,
} from "@packages/release";
import type { Files } from "~/usr/lib/runtime/core";
import { ask, type Tag } from "~/usr/lib/runtime/package";

export type {
  ReleaseChange,
  Collected,
  ManifestInput as ReleaseInputs,
  ReleaseOptions,
  SourceIdentity,
  WorkspaceChange,
} from "@packages/release";
export type ReleaseManifest = Manifest;

export type ReleaseInput = Omit<ReleaseParts, "pages" | "os" | "installed" | "runtime"> &
  Readonly<{
    pages: Files;
    os: Files;
    installed: Files;
    runtime: Files;
  }>;

const instance = create({});

function release<Key extends Tag<Effect>>(message: Message, tag: Key) {
  return ask(instance, message, tag);
}

export function assembleRelease(parts: ReleaseInput): Map<string, Uint8Array> {
  const { files } = release(
    {
      assembleRelease: {
        parts: {
          releaseId: parts.releaseId,
          source: parts.source,
          pages: [...parts.pages],
          os: [...parts.os],
          installed: [...parts.installed],
          runtime: [...parts.runtime],
        },
      },
    },
    "files",
  );

  return new Map(files);
}

export function releaseIdOf(
  source: SourceIdentity,
  options: ReleaseOptions,
  locks: ReadonlyArray<readonly [string, Uint8Array]>,
  node: string,
): string {
  const pairs = locks.map(([path, bytes]): [string, Uint8Array] => [path, bytes]);

  return release(
    {
      releaseId: {
        source,
        options,
        node,
        locks: pairs,
      },
    },
    "identity",
  ).value;
}

export function verifyManifest(files: Files, manifest: Manifest): Verification {
  return release(
    {
      verifyManifest: {
        files: [...files],
        manifest,
      },
    },
    "verification",
  ).value;
}

export function collectChanges(changes: ReadonlyArray<WorkspaceChange>): Collected {
  return release({ collectChanges: { changes: [...changes] } }, "collected").value;
}

export function groupByRepository(changes: ReadonlyArray<ReleaseChange>) {
  return new Map(release({ groupByRepository: { changes: [...changes] } }, "groups").values);
}

export function isText(bytes: Uint8Array): boolean {
  return release({ isText: { bytes } }, "text").value;
}

export function zipChanges(changes: ChangeSet): Uint8Array {
  return release({ zipChanges: { changes } }, "archive").bytes;
}

export async function renderPatch(
  changes: ReadonlyArray<ReleaseChange>,
  readBase: (path: string) => Promise<string | undefined>,
): Promise<string> {
  const base = new Map(
    await Promise.all(
      changes.map(async (change): Promise<[string, string | undefined]> => [
        change.path,
        await readBase(change.path),
      ]),
    ),
  );

  return release(
    {
      renderPatch: {
        changes: [...changes],
        base,
      },
    },
    "patch",
  ).text;
}
