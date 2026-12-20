import type { Controls, Tty, TtyDisplay, TerminalDisplay } from "./types.ts";
import { link, listeners } from "../../core/src/index.ts";
import { createScreen } from "./screen.ts";
import { createTty } from "./terminal.ts";

export function serveTty(port: MessagePort): Tty {
  const page = link<TtyDisplay>(port);

  const tty = createTty({
    write(text) {
      page.send("write", text);
    },
    resize(columns, rows) {
      page.send("resize", columns, rows);
    },
  });

  page.expose<Controls>({
    input: tty.input,
    interrupt: tty.interrupt,
    resize: tty.resize,
  });

  return {
    ...tty,
    dispose() {
      tty.dispose();
      page.close();
    },
  };
}

export function connectTerminal(port: MessagePort): TerminalDisplay & Readonly<{ close(): void }> {
  const server = link<Controls>(port);
  const screen = createScreen();
  const changes = listeners<[string]>();

  server.expose<TtyDisplay>({
    write(text) {
      screen.write(text);
      changes.emit(text);
    },
    resize(columns, rows) {
      screen.resize(columns, rows);
    },
  });

  return {
    screen,
    onChange: changes.add,
    input(data) {
      server.send("input", data);
    },
    interrupt() {
      server.send("interrupt");
    },
    resize(columns, rows) {
      server.send("resize", columns, rows);
    },
    close() {
      server.close();
    },
  };
}
