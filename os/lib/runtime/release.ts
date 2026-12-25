import { release } from "@modules/release@1";
import { canonicalBytes, type Files, type Plain } from "~/lib/runtime/core";
import type { Archive } from "~/lib/runtime/executable";
import type { Plan } from "~/lib/runtime/types";
import { moduleUrl, releaseFiles } from "~/lib/runtime/layout";

export type SourceIdentity = Plain<release.SourceIdentity>;
export type ReleaseManifest = Plain<release.ManifestInput>;

export type ReleaseInput = Readonly<{
  releaseId: string;
  source: SourceIdentity;
  pages: Files;
  os: Files;
  runtime: Files;
}>;

export type RuntimeParts = Readonly<{
  boot: Uint8Array;
  host: Uint8Array;
  plan: Plan;
  archive: Archive;
  records: Files;
}>;

export function runtimeFiles({ boot, host, plan, archive, records }: RuntimeParts) {
  return new Map([
    [releaseFiles.boot, boot],
    [releaseFiles.host, host],
    [releaseFiles.runtime, canonicalBytes({ plan, archive })],
    ...records.entries().map(([label, bytes]): [string, Uint8Array] => [moduleUrl(label), bytes]),
  ]);
}

export function assembleRelease(parts: ReleaseInput): Map<string, Uint8Array> {
  const [effect] = release.Instance.create().step({
    tag: "assemble-release",
    val: {
      releaseId: parts.releaseId,
      source: {
        commit: parts.source.commit,
        sourceDateEpoch: BigInt(parts.source.sourceDateEpoch),
        tracked: Object.entries(parts.source.tracked),
        local: Object.entries(parts.source.local),
      },
      pages: [...parts.pages],
      os: [...parts.os],
      runtime: [...parts.runtime],
    },
  });

  if (!effect) {
    throw new Error("The release package gave no answer");
  }

  return new Map(effect.val);
}
