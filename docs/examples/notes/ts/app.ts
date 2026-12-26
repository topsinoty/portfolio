import type * as contract from "topsi:app/app@1.0.0";

const escape = "\u{1B}";
const erase = "\u{7F}";
const folder = "/home/visitor/.local/state/notes";
const file = `${folder}/notes.txt`;
const made = 1;
const read = 2;
const written = 3;

type Mode = "live" | "add" | "list" | number;

function fs(id: number, op: contract.FileOp, path: string, text?: string): contract.Effect {
  return {
    tag: "fs",
    val: { id, op, path, ...(text !== undefined && { value: new TextEncoder().encode(text) }) },
  };
}

function bytes(outcome: contract.Outcome) {
  return outcome.tag === "value" && outcome.val.tag === "bytes"
    ? outcome.val.val
    : new Uint8Array();
}

class Instance {
  static create() {
    return new Instance("live");
  }

  static restore(state: Uint8Array) {
    const [draft = "", ...notes] = new TextDecoder().decode(state).split("\n");

    return new Instance("live", draft, notes.filter(Boolean));
  }

  #mode: Mode;
  #draft: string;
  #notes: Array<string>;

  constructor(mode: Mode, draft = "", notes: Array<string> = []) {
    this.#mode = mode;
    this.#draft = draft;
    this.#notes = notes;
  }

  #render(): contract.Effect {
    const listed = this.#notes.map((note) => `- ${note}\r\n`).join("");

    return { tag: "write", val: `${escape}[2J${escape}[HNotes\r\n${listed}> ${this.#draft}` };
  }

  #store() {
    return fs(written, "write", file, this.#notes.map((note) => `${note}\n`).join(""));
  }

  #start(words: ReadonlyArray<string>) {
    if (words[0] === "add") {
      this.#mode = "add";
      this.#draft = words.slice(1).join(" ");
    } else if (words[0] === "list") {
      this.#mode = "list";
    }

    return [fs(made, "mkdir", folder), fs(read, "read", file)];
  }

  #answered({ id, outcome }: contract.Answer): Array<contract.Effect> {
    if (id === read) {
      this.#notes = new TextDecoder().decode(bytes(outcome)).split("\n").filter(Boolean);

      if (this.#mode === "list") {
        const listed = this.#notes.map((note) => `- ${note}\r\n`).join("");

        return [
          { tag: "write", val: listed },
          { tag: "exit", val: 0 },
        ];
      }

      if (this.#mode === "add") {
        this.#notes.push(this.#draft);

        return [this.#store()];
      }

      if (typeof this.#mode === "number") {
        const latest = JSON.stringify(this.#notes.at(-1) ?? null);

        return [
          {
            tag: "reply",
            val: { id: this.#mode, outcome: { tag: "value", val: { tag: "json", val: latest } } },
          },
        ];
      }

      return [this.#render()];
    }

    if (id === written && this.#mode === "add") {
      return [
        { tag: "write", val: `added: ${this.#draft}\r\n` },
        { tag: "exit", val: 0 },
      ];
    }

    return [];
  }

  #typed(data: string): Array<contract.Effect> {
    const effects: Array<contract.Effect> = [];

    for (const character of data) {
      if (character === escape) {
        return [{ tag: "exit", val: 0 }];
      }

      if (character === "\r" && this.#draft) {
        this.#notes.push(this.#draft);
        this.#draft = "";
        effects.push(this.#store());
      } else if (character === erase) {
        this.#draft = this.#draft.slice(0, -1);
      } else if (character >= " ") {
        this.#draft += character;
      }
    }

    return [...effects, this.#render()];
  }

  step(message: contract.Message): Array<contract.Effect> {
    switch (message.tag) {
      case "init": {
        return this.#start(message.val.args);
      }

      case "result": {
        return this.#answered(message.val);
      }

      case "stdin": {
        return this.#typed(message.val);
      }

      case "stop": {
        return [{ tag: "exit", val: 130 }];
      }

      case "resize": {
        return this.#mode === "live" ? [this.#render()] : [];
      }

      case "serve": {
        if (message.val.method !== "latest") {
          return [
            {
              tag: "reply",
              val: { id: message.val.id, outcome: { tag: "error", val: "NOT_FOUND" } },
            },
          ];
        }

        this.#mode = message.val.id;

        return [fs(read, "read", file)];
      }

      default: {
        return [];
      }
    }
  }

  save() {
    return new TextEncoder().encode([this.#draft, ...this.#notes].join("\n"));
  }
}

export const app = { Instance };
