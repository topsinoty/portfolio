import { release } from "@modules/release@1";
import type { Files, Plain } from "~/lib/runtime/core";

export type SourceIdentity = Plain<release.SourceIdentity>;
export type ReleaseManifest = Plain<release.ManifestInput>;

export type ReleaseInput = Readonly<{
  releaseId: string;
  source: SourceIdentity;
  pages: Files;
  os: Files;
  runtime: Files;
}>;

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
