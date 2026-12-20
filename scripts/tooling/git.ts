import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

export async function git(...parameters: Array<string>): Promise<string> {
  const { stdout } = await execute("git", parameters, {
    encoding: "utf8",
    maxBuffer: 32_000_000,
  });

  return stdout.trimEnd();
}
