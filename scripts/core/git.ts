import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { lstat } from "node:fs/promises";
import { promisify } from "node:util";

const execute = promisify(execFile);

export async function git(...parameters: Array<string>): Promise<string> {
  const { stdout } = await execute("git", parameters, { encoding: "utf8", maxBuffer: 32_000_000 });

  return stdout.trimEnd();
}

function names(text: string) {
  return text.split("\0").filter(Boolean);
}

function stagedEntry(entry: string): [string, string] {
  const [header = "", name = ""] = entry.split("\t", 2);
  const [mode = "", digest = "", stage] = header.split(" ", 3);

  if (stage !== "0") {
    throw new Error(`Unresolved conflict in ${name}`);
  }

  return [name, `${mode} ${digest}`];
}

async function changedModes(candidates: ReadonlyArray<string>, tracked: Map<string, string>) {
  const modes = new Map<string, string>();

  for (const name of candidates) {
    try {
      const info = await lstat(name);

      if (!info.isFile()) {
        throw new Error(`Unsupported source file ${name}`);
      }

      modes.set(name, info.mode & constants.S_IXUSR ? "100755" : "100644");
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw error;
      }

      tracked.delete(name);
    }
  }

  return modes;
}

export async function identity() {
  const tracked = new Map(
    names(await git("ls-files", "-z", "--stage")).map((entry) => stagedEntry(entry)),
  );
  const local = new Map<string, string>();
  const modified = names(await git("ls-files", "-z", "--modified", "--deduplicate"));
  const added = names(
    await git("ls-files", "-z", "--others", "--exclude-standard", "--", "os", "modules"),
  );
  const modes = await changedModes([...modified, ...added], tracked);

  if (modes.size > 0) {
    const hashed = await git("hash-object", "--no-filters", "--", ...modes.keys());
    const hashes = hashed.split("\n");

    for (const [index, [name, mode]] of [...modes].entries()) {
      (tracked.has(name) ? tracked : local).set(name, `${mode} ${hashes[index] ?? ""}`);
    }
  }

  const commit = await git("rev-parse", "HEAD");

  return {
    commit,
    sourceDateEpoch: Number(await git("show", "-s", "--format=%ct", commit)),
    tracked: Object.fromEntries(tracked),
    local: Object.fromEntries(local),
  };
}
