import type { Kernel } from "~/lib/runtime/kernel/types";
import type { Binding } from "~/lib/command";
import type { driverLinks } from "~/lib/runtime/kernel/drivers";

type Output = Readonly<{ write(text: string): void }>;

export type Session = Readonly<{
  kernel: Kernel;
  output: Output;
  sync: () => Promise<void>;
  driver: ReturnType<typeof driverLinks>;
  commands: ReadonlyArray<Binding>;
}>;

async function installSystemPackages(kernel: Kernel, output: Output) {
  const { pid } = kernel.spawn("/bin/pkgm.ts", ["setup"], { stdout: output, stderr: output });
  const { code } = await kernel.wait(pid);

  if (code !== 0) {
    throw new Error("The system packages could not be installed");
  }
}

export async function startSession({ kernel, output, sync, driver, commands }: Session) {
  await installSystemPackages(kernel, output);
  await sync();

  const display = await driver("display");

  await display.remote["start"]?.();
  kernel.log("Display started");

  const manager = commands.find((item) => item.name === "wm");

  if (manager) {
    kernel.spawn(manager.path, [], { stdout: output, stderr: output });
  }
}
