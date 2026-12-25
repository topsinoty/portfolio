import { spawn, type SpawnOptions } from "node:child_process";
import { once } from "node:events";

export async function run(
  command: string,
  parameters: ReadonlyArray<string>,
  options: SpawnOptions = {},
) {
  const child = spawn(command, parameters, { stdio: "inherit", ...options });
  await once(child, "exit");

  const code = child.exitCode;

  if (code === 0) {
    return;
  }

  process.exitCode = code ?? 1;
  throw new Error(`${command} ${parameters.join(" ")} exited with ${String(code)}`);
}
