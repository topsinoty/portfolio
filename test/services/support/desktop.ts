import { ok, refused } from "./service.ts";

export function window(key: string) {
  return { key, application: "demo", x: -4, y: 8, width: 640, height: 480, minimized: false };
}

export function surface(text: string) {
  return { title: "Demo", text, field: { label: "Command line in /home", text: "ec" } };
}

type Answer = (input: Record<string, unknown>) => unknown;

export const save: Answer = () => ok({ revision: "r1" });

export function system() {
  const started = { count: 0 };

  function start() {
    started.count += 1;

    return ok({ process: `p${String(started.count)}` });
  }

  const answers: Record<"restore" | "save" | "open" | "input" | "cancel", Answer> = {
    restore: () => ok(),
    save,
    open: ({ application }) => (application === "gone" ? refused("MISSING") : start()),
    input: () => ok(),
    cancel: () => ok(),
  };
  const imports: Record<string, Answer> = {
    Record: () => ok(),
    Restore: (input) => answers.restore(input),
    Save: (input) => answers.save(input),
    Open: (input) => answers.open(input),
    Show: () => ok(),
    Input: (input) => answers.input(input),
    Cancel: (input) => answers.cancel(input),
  };

  function conflict() {
    answers.save = () => {
      answers.save = save;

      return refused("CONFLICT");
    };
  }

  return { answers, imports, conflict };
}
