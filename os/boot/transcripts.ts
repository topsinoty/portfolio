import { tty } from "@packages/tty";
import type { Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import { transcripts } from "~/lib/runtime/schema";
import type { Transcript } from "~/boot/display/terminal";

const none: Transcript = {
  replay: "",
  record: () => undefined,
};

export async function createTranscripts(kernel: Link<Control>) {
  const store = tty.Instance.create({ kind: "transcript" });
  const saved = transcripts.safeParse(await kernel.call("readState", "tty"));
  const entries = Object.entries(saved.success ? saved.data : {});
  let isSaving = false;

  for (const [key, text] of entries) {
    store.step({
      tag: "record",
      val: {
        key,
        text,
      },
    });
  }

  async function save() {
    isSaving = false;

    await kernel.call(
      "writeState",
      "tty",
      Object.fromEntries(store.save().transcript?.entries ?? []),
    );
  }

  return (key: string | undefined): Transcript => {
    if (key === undefined) {
      return none;
    }

    return {
      replay:
        store
          .step({
            tag: "replay",
            val: key,
          })
          .find((effect) => effect.tag === "replayed")?.val ?? "",
      record(text) {
        store.step({
          tag: "record",
          val: {
            key,
            text,
          },
        });

        if (isSaving) {
          return;
        }

        isSaving = true;
        queueMicrotask(() => void save());
      },
    };
  };
}
