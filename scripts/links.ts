import { execFile, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import paths from "node:path";
import { promisify } from "node:util";
import { checked, readLimited, sha256 } from "../packages/foundation/src/index.ts";

const version = "0.24.2";
const directory = "lychee-x86_64-unknown-linux-musl";
const tarball = `build/lychee-v${version}.tar.gz`;
const archiveHash = "73657a111819a30c47c08352896796f23d64e4eb2b3ed39b6d32149241566fc5";
const executableHash = "5c44b077feb43359fb7ad0fd60452e33e1ed8a7bfdbfe6fdad029a020252943b";
const local = "build/lychee";
const execute = promisify(execFile);

async function lychee(): Promise<string> {
  if (process.platform !== "linux" || process.arch !== "x64") {
    const { stdout } = await execute("lychee", ["--version"]);

    if (stdout.trim() !== `lychee ${version}`) {
      throw new Error(`Install Lychee ${version}`);
    }

    return "lychee";
  }

  if (!existsSync(local)) {
    await mkdir("build", { recursive: true });
    const address = `https://github.com/lycheeverse/lychee/releases/download/lychee-v${version}/${directory}.tar.gz`;

    if (!existsSync(tarball)) {
      const bytes = await readLimited(await fetch(address), 64_000_000);

      await writeFile(
        tarball,
        await checked(bytes, {
          size: bytes.byteLength,
          sha256: archiveHash,
        }),
      );
    }

    if ((await sha256(await readFile(tarball))) !== archiveHash) {
      throw new Error("Lychee archive checksum mismatch");
    }

    await execute("tar", [
      "-xzf",
      tarball,
      "-C",
      "build",
      "--strip-components=1",
      `${directory}/lychee`,
    ]);
  }

  if ((await sha256(await readFile(local))) !== executableHash) {
    throw new Error("Lychee executable checksum mismatch");
  }

  return local;
}

const command = await lychee();

const mode = process.argv.includes("--online")
  ? ["--exclude-all-private", "--max-retries", "2"]
  : ["--offline"];

const result = spawnSync(
  command,
  [
    ...mode,
    "--no-progress",
    "--include-fragments=full",
    "--index-files",
    "index.html",
    "--root-dir",
    paths.resolve("dist"),
    "dist/**/*.html",
  ],
  { stdio: "inherit" },
);

if (result.error) {
  throw result.error;
}

process.exitCode = result.status ?? 1;
