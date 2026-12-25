import type { app as contract } from "@modules/app@1";

const escape = "\u{1B}";

class Instance {
  static create() {
    return new Instance();
  }

  static restore() {
    return new Instance();
  }

  #columns = 40;
  #rows = 10;
  #key = "";

  #draw(): contract.Effect {
    const width = Math.max(this.#columns, 24);
    const edge = `+${"-".repeat(width - 2)}+\r\n`;
    const lines = [
      `| screen ${String(this.#columns)}x${String(this.#rows)}`,
      `| key: ${this.#key}`,
      "| q quits",
    ];
    const body = lines.map((line) => `${line.padEnd(width - 1)}|\r\n`).join("");

    return { tag: "write", val: `${escape}[2J${escape}[H${edge}${body}${edge}` };
  }

  step(message: contract.Message): Array<contract.Effect> {
    if (message.tag === "stdin" && message.val === "q") {
      return [{ tag: "exit", val: 0 }];
    }

    if (message.tag === "stop") {
      return [{ tag: "exit", val: 130 }];
    }

    if (message.tag === "result") {
      return [];
    }

    if (message.tag === "stdin") {
      this.#key = message.val.replaceAll(escape, "^[");
    } else if (message.tag === "resize") {
      this.#columns = message.val.columns;
      this.#rows = message.val.rows;
    }

    return [this.#draw()];
  }

  save() {
    return new Uint8Array();
  }
}

export const app = { Instance };
