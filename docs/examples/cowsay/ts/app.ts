import type * as contract from "topsi:app/app@1.0.0";

function cow(text: string) {
  const width = Array.from(text, String).length + 2;
  const lines = [
    ` ${"_".repeat(width)}`,
    `< ${text} >`,
    ` ${"-".repeat(width)}`,
    String.raw`        \   ^__^`,
    String.raw`         \  (oo)\_______`,
    "            (__)\\       )\\/\\",
    "                ||----w |",
    "                ||     ||",
  ];

  return lines.map((line) => `${line}\r\n`).join("");
}

function latest(outcome: contract.Outcome) {
  const found: unknown =
    outcome.tag === "value" && outcome.val.tag === "json" ? JSON.parse(outcome.val.val) : undefined;

  return typeof found === "string" ? found : "moo";
}

function say(text: string): Array<contract.Effect> {
  return [
    { tag: "write", val: cow(text) },
    { tag: "exit", val: 0 },
  ];
}

class Instance {
  static create() {
    return new Instance();
  }

  static restore() {
    return new Instance();
  }

  step(message: contract.Message): Array<contract.Effect> {
    switch (message.tag) {
      case "init": {
        if (message.val.args.length > 0) {
          return say(message.val.args.join(" "));
        }

        return [
          { tag: "call", val: { id: 1, interface: "notes@1", method: "latest", args: "{}" } },
        ];
      }

      case "result": {
        return message.val.id === 1 ? say(latest(message.val.outcome)) : [];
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
