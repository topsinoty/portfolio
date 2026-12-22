import { link } from "~/usr/lib/runtime/core/port";
import { listeners } from "~/usr/lib/runtime/core";
import { create, type Effect, type Frame, type Message } from "@packages/tty";
import type { Controls, TtyDisplay } from "~/usr/lib/runtime/terminal";

export type KeyPress = Readonly<{
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}>;

export function connectTerminal(port: MessagePort) {
  const server = link<Controls>(port);

  const instance = create({
    kind: "terminal",
    columns: 80,
    rows: 24,
  });

  const changes = listeners<[string]>();
  const drawn: { frame?: Frame } = {};

  function step(message: Message) {
    const effects: Array<Effect> = instance.step(message);

    for (const effect of effects) {
      if (effect === "interrupt") {
        server.send("interrupt");
      } else if ("changed" in effect) {
        changes.emit(effect.changed.visible);
      } else if ("input" in effect) {
        server.send("input", effect.input.data);
      } else if ("frame" in effect) {
        drawn.frame = effect.frame;
      } else {
        throw new Error("Unexpected transcript effect in terminal mode");
      }
    }

    return effects;
  }

  server.expose<TtyDisplay>({
    write(text) {
      step({ write: { text } });
    },
    resize(columns, rows) {
      step({
        resize: {
          columns,
          rows,
        },
      });
    },
  });

  return {
    onChange: changes.add,
    draw(): Frame | undefined {
      delete drawn.frame;
      step("draw");

      return drawn.frame;
    },
    key(press: KeyPress, hasSelection: boolean) {
      const { key, ctrlKey: ctrl, altKey: alt, metaKey: meta } = press;

      return (
        step({
          key: {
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
      step({ paste: { text } });
    },
    input(data: string) {
      server.send("input", data);
    },
    resize(columns: number, rows: number) {
      server.send("resize", columns, rows);
    },
    close() {
      server.close();
    },
  };
}

export type TerminalDisplay = ReturnType<typeof connectTerminal>;
