import { readFile } from "node:fs/promises";
import {
  canonicalBytes,
  comparePaths,
  encode,
  fingerprint,
  sha256,
  type Files,
} from "../../packages/foundation/src/index.ts";
import { createManifest } from "../../packages/release/src/index.ts";
import { git } from "./git.ts";

export interface ReleaseOptions {
  readonly profiles: "all" | ReadonlyArray<string>;
  readonly origin: string;
  readonly base: string;
  readonly features: Readonly<Record<string, boolean>>;
}
export interface SourceIdentity {
  readonly commit: string;
  readonly sourceDateEpoch: number;
  readonly tracked: ReadonlyMap<string, string>;
  readonly isDirty: boolean;
}
export interface OsEntry {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
  readonly kind: "tracked" | "generated" | "installed";
  readonly blob?: string;
}

const lockFiles = ["os/etc/build.lock", "os/etc/packages.lock", "pnpm-lock.yaml"];

function trackedEntry(line: string): readonly [string, string, string] {
  const [meta = "", path = ""] = line.split("\t", 2);
  const [mode = "", , blob = ""] = meta.split(" ", 3);

  return [path, mode, blob];
}

export async function sourceIdentity(): Promise<SourceIdentity> {
  const commit = await git("rev-parse", "HEAD");
  const working = await git("stash", "create");
  const listing = await git("ls-tree", "-r", working || commit);

  return {
    commit,
    sourceDateEpoch: Number(await git("show", "-s", "--format=%ct", "HEAD")),
    isDirty: working !== "",
    tracked: new Map(
      listing
        .split("\n")
        .filter(Boolean)
        .map((line) => trackedEntry(line))
        .map(([path, mode, blob]) => [path, `${mode} ${blob}`]),
    ),
  };
}

async function lockEntry(path: string): Promise<readonly [string, string]> {
  const bytes = await readFile(path);

  return [path, await sha256(bytes)];
}

export async function releaseIdOf(
  source: SourceIdentity,
  options: ReleaseOptions & { readonly origins?: Readonly<Record<string, string>> },
) {
  const locks = await Promise.all(lockFiles.map(async (path) => lockEntry(path)));

  return sha256(
    canonicalBytes({
      commit: source.commit,
      sourceDateEpoch: source.sourceDateEpoch,
      tracked: Object.fromEntries(source.tracked),
      locks: Object.fromEntries(locks),
      node: process.version,
      options,
    }),
  );
}

async function osIndex(files: Files, source: SourceIdentity): Promise<Array<OsEntry>> {
  const paths = files.keys().toArray().toSorted(comparePaths);

  return Promise.all(
    paths.map(async (path) => {
      const bytes = files.get(path) ?? new Uint8Array();
      const tracked = source.tracked.get(`os${path}`);
      const blob = tracked?.split(" ", 2)[1];

      return {
        path,
        ...(await fingerprint(bytes)),
        kind: tracked ? "tracked" : "generated",
        ...(blob && { blob }),
      };
    }),
  );
}

export interface ReleaseParts {
  readonly releaseId: string;
  readonly source: SourceIdentity;
  readonly pages: Files;
  readonly os: Files;
  readonly boot: Uint8Array;
  readonly worker: Uint8Array;
}

export async function assembleRelease(parts: ReleaseParts): Promise<Map<string, Uint8Array>> {
  const { releaseId, source, pages, os, boot, worker } = parts;
  const payload = new Map<string, Uint8Array>(pages);
  const index = await osIndex(os, source);

  payload.set("/boot.js", boot);
  payload.set("/build-worker.js", worker);
  payload.set("/_os/index.json", canonicalBytes(index));

  for (const [path, bytes] of os) {
    payload.set(`/_os${path}`, bytes);
  }

  const manifest = canonicalBytes(
    await createManifest(payload, {
      releaseId,
      commit: source.commit,
      sourceDateEpoch: source.sourceDateEpoch,
    }),
  );

  const root = `/releases/${releaseId}`;
  const output = new Map<string, Uint8Array>(pages);

  for (const [path, bytes] of payload) {
    output.set(`${root}${path}`, bytes);
  }

  output.set(`${root}/manifest.json`, manifest);

  const pointer = {
    releaseId,
    manifest: `${root}/manifest.json`,
    sha256: await sha256(manifest),
  };

  output.set("/_build.json", encode(JSON.stringify(pointer)));

  return output;
}
