import type { Kernel } from "~/lib/runtime/kernel/types";

type Output = Readonly<{ write(text: string): void }>;

export async function installSystemPackages(kernel: Kernel, output: Output) {
  const { pid } = kernel.spawn("/bin/pkgm.ts", ["setup"], { stdout: output, stderr: output });
  const { code } = await kernel.wait(pid);

  if (code !== 0) {
    throw new Error("The system packages could not be installed");
  }
}
