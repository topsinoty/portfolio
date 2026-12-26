import type * as contract from "topsi:app/app@1.0.0";

const opened = 1;
const drawn = 2;

function call(id: number, method: string, args: unknown): contract.Effect {
  return { tag: "call", val: { id, interface: "display@1", method, args: JSON.stringify(args) } };
}

class Instance {
  static create() {
    return new Instance();
  }

  static restore() {
    return new Instance();
  }

  #surface = 0;
  #columns = 40;
  #rows = 10;
  #key = "";

  #draw(): Array<contract.Effect> {
    const width = Math.max(this.#columns, 24);
    const edge = `+${"-".repeat(width - 2)}+`;
    const body = [
      `| screen ${String(this.#columns)}x${String(this.#rows)}`,
      `| key: ${this.#key}`,
      "| q quits",
    ].map((line) => `${line.padEnd(width - 1)}|`);
    const lines = [edge, ...body, edge].map((text, index) => ({
      after: [],
      before: [{ style: "", text }],
      index,
    }));
    const frame = { dropped: 0, lines, total: lines.length };

    return [call(drawn, "draw", { frame, surface: this.#surface })];
  }

  #input(event: contract.Input): Array<contract.Effect> {
    switch (event.tag) {
      case "key": {
        if (event.val.key.key === "q") {
          return [{ tag: "exit", val: 0 }];
        }

        this.#key = event.val.key.key;

        return this.#draw();
      }

      case "resize": {
        this.#columns = event.val.size.columns;
        this.#rows = event.val.size.rows;

        return this.#draw();
      }

      case "close": {
        return [{ tag: "exit", val: 0 }];
      }

      default: {
        return [];
      }
    }
  }

  step(message: contract.Message): Array<contract.Effect> {
    switch (message.tag) {
      case "init": {
        return [call(opened, "open", { title: "screen" })];
      }

      case "result": {
        const { id, outcome } = message.val;

        if (id !== opened || outcome.tag !== "value" || outcome.val.tag !== "json") {
          return [];
        }

        this.#surface = Number(JSON.parse(outcome.val.val));

        return this.#draw();
      }

      case "input": {
        return this.#input(message.val);
      }

      case "stop": {
        return [{ tag: "exit", val: 130 }];
      }

      default: {
        return [];
      }
    }
  }

  save() {
    return new Uint8Array();
  }
}

export const app = { Instance };
