import { ok, refused } from "./service.ts";

export function window(key: string) {
  return { key, application: "demo", x: -4, y: 8, width: 640, height: 480, minimized: false };
}

export function surface(text: string) {
  return { title: "Demo", text, field: { label: "Command line", text: "ec" } };
}

type Answer = (input: Record<string, unknown>) => unknown;

export const save: Answer = () => ok({ revision: "r1" });

export function system() {
  const spawned = { count: 0 };

  function spawn() {
    spawned.count += 1;

    return ok({ process: `p${String(spawned.count)}`, thread: "t1" });
  }

  const answers: Record<"restore" | "save" | "spawn" | "send" | "kill", Answer> = {
    restore: () => ok(),
    save,
    spawn: ({ module }) => (module === "gone" ? refused("MISSING") : spawn()),
    send: () => ok({ waiting: true }),
    kill: () => ok(),
  };
  const caller = { process: "init", module: "supervisor", roles: ["os.supervisor#Supervisor"] };
  const imports: Record<string, Answer> = {
    Origin: () => ok({ ...caller, tick: 1 }),
    Record: () => ok(),
    Restore: (input) => answers.restore(input),
    Save: (input) => answers.save(input),
    Spawn: (input) => answers.spawn(input),
    Send: (input) => answers.send(input),
    Kill: (input) => answers.kill(input),
  };

  function conflict() {
    answers.save = () => {
      answers.save = save;

      return refused("CONFLICT");
    };
  }

  return { answers, imports, conflict, caller };
}
