import type { tty } from "@modules/tty@1";
import type { Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import { transcripts } from "~/lib/runtime/schema";
import type { Transcript } from "~/boot/display/terminal";

const none: Transcript = { replay: "", record: () => undefined };

export class Transcripts {
  static async open(kernel: Link<Control>, terminal: typeof tty) {
    const saved = transcripts.safeParse(await kernel.remote.readState("tty"));

    return new Transcripts(kernel, terminal, saved.success ? saved.data : {});
  }

  readonly #kernel: Link<Control>;
  readonly #store: tty.Instance;
  #isSaving = false;

  readonly get = (key: string | undefined): Transcript => {
    if (key === undefined) {
      return none;
    }

    return {
      replay:
        this.#store.step({ tag: "replay", val: key }).find((effect) => effect.tag === "replayed")
          ?.val ?? "",
      record: (text) => {
        this.#record(key, text);

        if (this.#isSaving) {
          return;
        }

        this.#isSaving = true;
        queueMicrotask(() => void this.#save());
      },
    };
  };

  constructor(
    kernel: Link<Control>,
    terminal: typeof tty,
    saved: Readonly<Record<string, string>>,
  ) {
    this.#kernel = kernel;
    this.#store = terminal.Instance.create({ kind: "transcript" });

    for (const [key, text] of Object.entries(saved)) {
      this.#record(key, text);
    }
  }

  #record(key: string, text: string) {
    this.#store.step({ tag: "record", val: { key, text } });
  }

  async #save() {
    this.#isSaving = false;

    await this.#kernel.remote.writeState(
      "tty",
      Object.fromEntries(this.#store.save().transcript?.entries ?? []),
    );
  }
}
