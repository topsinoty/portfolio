import { release } from "@packages/release";
import type { Files } from "~/lib/runtime/core";

type Plain<T> = {
  readonly [Key in keyof T]: T[Key] extends bigint
    ? number
    : T[Key] extends Array<[string, infer Value]>
      ? Readonly<Record<string, Value>>
      : T[Key];
};

export type ReleaseInputs = Plain<release.ManifestInput>;
export type SourceIdentity = Plain<release.SourceIdentity>;
export type ReleaseManifest = Plain<release.Manifest>;

export type ReleaseOptions = Omit<Plain<release.ReleaseOptions>, "profiles"> &
  Readonly<{ profiles: "all" | ReadonlyArray<string> }>;

export type ReleaseInput = Readonly<{
  releaseId: string;
  source: SourceIdentity;
  pages: Files;
  os: Files;
  runtime: Files;
}>;

const instance = release.Instance.create();

function step(message: release.Message) {
  const [effect] = instance.step(message);

  if (!effect) {
    throw new Error("The release package gave no answer");
  }

  return effect;
}

function source(value: SourceIdentity): release.SourceIdentity {
  return {
    commit: value.commit,
    sourceDateEpoch: BigInt(value.sourceDateEpoch),
    tracked: Object.entries(value.tracked),
    local: Object.entries(value.local),
  };
}

function manifest(value: ReleaseManifest): release.Manifest {
  return {
    releaseId: value.releaseId,
    commit: value.commit,
    sourceDateEpoch: BigInt(value.sourceDateEpoch),
    files: value.files.map(({ path, size, sha256 }) => ({
      path,
      size,
      sha256,
    })),
  };
}

export function assembleRelease(parts: ReleaseInput): Map<string, Uint8Array> {
  const effect = step({
    tag: "assemble-release",
    val: {
      releaseId: parts.releaseId,
      source: source(parts.source),
      pages: [...parts.pages],
      os: [...parts.os],
      runtime: [...parts.runtime],
    },
  });

  if (effect.tag !== "files") {
    throw new Error(`EXPECTED_files: ${effect.tag}`);
  }

  return new Map(effect.val);
}

export function releaseIdOf(
  identity: SourceIdentity,
  options: ReleaseOptions,
  locks: ReadonlyArray<readonly [string, Uint8Array]>,
  node: string,
): string {
  const effect = step({
    tag: "release-id",
    val: {
      node,
      source: source(identity),
      options: {
        profiles:
          options.profiles === "all"
            ? { tag: "all" }
            : {
                tag: "only",
                val: [...options.profiles],
              },
        origin: options.origin,
        base: options.base,
        features: Object.entries(options.features),
      },
      locks: locks.map(([path, bytes]): [string, Uint8Array] => [path, bytes]),
    },
  });

  if (effect.tag !== "identity") {
    throw new Error(`EXPECTED_identity: ${effect.tag}`);
  }

  return effect.val;
}

export function verifyManifest(files: Files, value: ReleaseManifest): release.Verification {
  const effect = step({
    tag: "verify-manifest",
    val: {
      files: [...files],
      manifest: manifest(value),
    },
  });

  if (effect.tag !== "verification") {
    throw new Error(`EXPECTED_verification: ${effect.tag}`);
  }

  return effect.val;
}
