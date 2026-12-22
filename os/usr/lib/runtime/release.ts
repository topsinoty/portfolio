import {
  create,
  type Effect,
  type Manifest,
  type Message,
  type ReleaseOptions,
  type ReleaseParts,
  type SourceIdentity,
  type Verification,
} from "@packages/release";
import type { Files } from "~/usr/lib/runtime/core";
import { ask, type Tag } from "~/usr/lib/runtime/package";

export type {
  ManifestInput as ReleaseInputs,
  ReleaseOptions,
  SourceIdentity,
} from "@packages/release";
export type ReleaseManifest = Manifest;

export type ReleaseInput = Omit<ReleaseParts, "pages" | "os" | "runtime"> &
  Readonly<{
    pages: Files;
    os: Files;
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
