import type { Call, Reply } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";

export async function perform(fs: FileSystem, call: Call): Promise<Reply> {
  if (call === "status") {
    return { status: fs.status() };
  }

  if (typeof call === "string") {
    throw new TypeError("UNSUPPORTED");
  }

  if ("stat" in call) {
    return { info: (await fs.stat(call.stat.path)) ?? undefined };
  }

  if ("read" in call) {
    return { bytes: await fs.read(call.read.path) };
  }

  if ("list" in call) {
    return { entries: await fs.list(call.list.path) };
  }

  if ("write" in call) {
    return { revision: await fs.write(call.write.path, call.write.bytes) };
  }

  throw new TypeError("UNSUPPORTED");
}
