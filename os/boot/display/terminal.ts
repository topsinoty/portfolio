import { link } from "~/lib/runtime/core/port";
import { listeners } from "~/lib/runtime/core";
import { tty } from "@packages/tty";
import type { TerminalEvents, TerminalOutput } from "~/lib/runtime/types";

export type Transcript = Readonly<{
  replay: string;
  record(text: string): void;
}>;

export type KeyPress = Readonly<{
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}>;

export function connectTerminal(port: MessagePort, transcript: Transcript) {
  const process = link<TerminalEvents>(port);

  const instance = tty.Instance.create({
    kind: "terminal",
    columns: 80,
    rows: 24,
  });

  const changes = listeners<[string]>();
  const drawn: { frame?: tty.Frame } = {};

  function apply(effect: tty.Effect) {
    switch (effect.tag) {
      case "interrupt": {
        process.send("interrupt");

        return;
      }

      case "changed": {
        changes.emit(effect.val);

        return;
      }

      case "input": {
        process.send("data", effect.val);

        return;
      }

      case "frame": {
        drawn.frame = effect.val;

        return;
      }

      case "replayed": {
        throw new Error("Unexpected transcript effect in terminal mode");
      }
    }
  }

  function step(message: tty.Message) {
    const effects = instance.step(message);

    for (const effect of effects) {
      apply(effect);
    }

    return effects;
  }

  step({
    tag: "write",
    val: transcript.replay,
  });

  process.expose<TerminalOutput>({
    write(text) {
      step({
        tag: "write",
        val: text,
      });

      transcript.record(text);
    },
  });

  return {
    onChange: changes.add,
    draw(): tty.Frame | undefined {
      delete drawn.frame;
      step({ tag: "draw" });

      return drawn.frame;
    },
    key(press: KeyPress, hasSelection: boolean) {
      const { key, ctrlKey: ctrl, altKey: alt, metaKey: meta } = press;

      return (
        step({
          tag: "key",
          val: {
            key,
            ctrl,
            alt,
            meta,
            selection: hasSelection,
          },
        }).length > 0
      );
    },
    paste(text: string) {
      step({
        tag: "paste",
        val: text,
      });
    },
    input(data: string) {
      process.send("data", data);
    },
    resize(columns: number, rows: number) {
      step({
        tag: "resize",
        val: {
          columns,
          rows,
        },
      });

      process.send("resize", columns, rows);
    },
    close() {
      process.close();
    },
  };
}

export type TerminalDisplay = ReturnType<typeof connectTerminal>;
