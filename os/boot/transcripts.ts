import { create } from "@packages/tty";
import type { Link } from "~/usr/lib/runtime/core";
import { collect } from "~/usr/lib/runtime/package";
import type { Control } from "~/usr/lib/runtime/ports";
import { transcripts } from "~/usr/lib/runtime/schema";
import type { Transcript } from "~/boot/display/terminal";

const none: Transcript = {
  replay: "",
  record: () => undefined,
};

export async function createTranscripts(kernel: Link<Control>) {
  const store = create({ kind: "transcript" });
  const saved = transcripts.safeParse(await kernel.call("readState", "tty"));
  const entries = Object.entries(saved.success ? saved.data : {});
  let isSaving = false;

  for (const [key, text] of entries) {
    store.step({
      record: {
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
      replay: collect(store.step({ replay: { key } }), "replayed")[0]?.text ?? "",
      record(text) {
        store.step({
          record: {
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
