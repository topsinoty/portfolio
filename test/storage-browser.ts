import { createOverlay, memoryBase } from "~/lib/runtime/filesystem";
import { missing } from "~/lib/runtime/filesystem/missing";
import { openWorkspace } from "~/boot/workspace/browser";
import { decode, encode, messageOf } from "~/lib/runtime/core";

const parameters = new URLSearchParams(location.search);
const digit = parameters.get("release") ?? "a";

const release = {
  baseRelease: digit.repeat(64),
  baseCommit: digit.repeat(40),
};

const file = "/home/visitor/notes.txt";

function button(label: string, action: () => Promise<string>) {
  const element = document.createElement("button");

  element.textContent = label;

  element.addEventListener("click", () => {
    void (async () => {
      try {
        document.title = await action();
      } catch (error) {
        document.title = messageOf(error);
      }
    })();
  });

  return element;
}

async function run() {
  const workspace = await openWorkspace(release, () => undefined);
  const fs = createOverlay(memoryBase(new Map()), workspace.options);
  const { backend, revision, readOnly, reason } = fs.status();
  const text = (await fs.stat(file)) === missing ? "" : decode(await fs.read(file));

  document.body.append(
    button("Save", async () => String(await fs.write(file, encode("paid in bytes")))),
    button("Reset", async () => {
      await workspace.reset(release);

      return "reset";
    }),
  );

  document.title = [
    backend,
    readOnly ? "locked" : "writer",
    workspace.record().baseRelease[0],
    String(revision),
    text,
    reason,
  ].join("|");
}

try {
  await run();
} catch (error) {
  document.title = `Failed ${messageOf(error)}`;
}
