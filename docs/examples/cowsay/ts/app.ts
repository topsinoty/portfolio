import type { app as contract } from "@modules/app@1";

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
        return [
          { tag: "write", val: cow(message.val.args.join(" ") || "moo") },
          { tag: "exit", val: 0 },
        ];
      }

      case "stop": {
        return [{ tag: "exit", val: 130 }];
      }

      case "stdin":
      case "resize":
      case "result": {
        return [];
      }
    }
  }

  save() {
    return new Uint8Array();
  }
}

export const app = { Instance };
