import { createOverlay, memoryBase } from "~/usr/lib/runtime/filesystem";
import { openWorkspace } from "~/boot/workspace/browser";
import { decode, encode, messageOf } from "@packages/core";

const parameters = new URLSearchParams(location.search);
const digit = parameters.get("release") ?? "a";

const release = {
  baseRelease: digit.repeat(64),
  baseCommit: digit.repeat(40),
};

const file = "/home/visitor/notes.txt";

async function run(): Promise<void> {
  const workspace = await openWorkspace(release);
  const fs = createOverlay(memoryBase(new Map()), workspace.options);
  const { backend, revision, readOnly, reason } = fs.status();
  const text = (await fs.stat(file)) ? decode(await fs.read(file)) : "";
  const button = document.createElement("button");

  button.textContent = "Save";

  button.addEventListener("click", () => {
    void fs
      .write(file, encode("paid in bytes"))
      .then((next) => {
        document.title = String(next);
      })
      .catch((error: unknown) => {
        document.title = messageOf(error);
      });
  });

  const reset = document.createElement("button");

  reset.textContent = "Reset";

  reset.addEventListener("click", () => {
    void workspace
      .reset(release)
      .then(() => {
        document.title = "reset";
      })
      .catch((error: unknown) => {
        document.title = messageOf(error);
      });
  });

  document.body.append(button, reset);

  document.title = [
    backend,
    readOnly ? "locked" : "writer",
    workspace.record().baseRelease[0],
    String(revision),
    text,
    reason,
  ].join("|");
}

void run().catch((error: unknown) => {
  document.title = `Failed ${messageOf(error)}`;
});
