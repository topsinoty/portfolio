import type {
  create,
  Effect,
  EventKind,
  Exit,
  DirectoryEntry,
  HostKind,
  HostPolicy,
  Message,
  SystemEvent,
} from "@packages/kernel";
import { answer, ask } from "~/usr/lib/runtime/package";

type Instance = ReturnType<typeof create>;

export function receive(instance: Instance, message: Message): Effect {
  const [effect] = instance.step(message);

  if (!effect) {
    throw new Error("EMPTY_EFFECT");
  }

  return effect;
}

export function hostPolicy(
  instance: Instance,
  source: string,
  kind: HostKind,
  name: string,
): HostPolicy {
  return ask(
    instance,
    {
      hostPolicy: {
        source,
        kind,
        name,
      },
    },
    "hostPolicy",
  ).policy;
}

export function event(
  instance: Instance,
  kind: EventKind,
  pid: number,
  result?: Exit,
): SystemEvent {
  return ask(
    instance,
    {
      event: {
        kind,
        pid,
        ...(result && { result }),
      },
    },
    "event",
  ).event;
}

export function sequence(instance: Instance) {
  return ask(instance, "sequence", "sequence").value;
}

export const spawned = (effect: Effect) => answer([effect], "spawned").details;
export const processes = (effect: Effect) => answer([effect], "processes").items;
export const stopped = (effect: Effect) => answer([effect], "stopped").children;
export const waited = (effect: Effect) => answer([effect], "waited").outcome;
export const isRetained = (effect: Effect) => answer([effect], "completed").retain;
export const cwd = (effect: Effect) => answer([effect], "cwd").path;
export const generated = (effect: Effect) => answer([effect], "generated").paths;
export const isVisible = (effect: Effect) => answer([effect], "visible").visible;
export const resolved = (effect: Effect) => answer([effect], "resolved").prefix;
export const revoked = (effect: Effect) => answer([effect], "revoked");
export const reserved = (effect: Effect) => answer([effect], "reserved");
export const isValid = (effect: Effect) => answer([effect], "valid").valid;
export const isReady = (effect: Effect) => answer([effect], "ready").changed;
export const isTimedOut = (effect: Effect) => answer([effect], "timedOut").timedOut;
export const interfaces = (effect: Effect) => answer([effect], "interfaces").records;
export const virtualFiles = (effect: Effect) => answer([effect], "virtualFiles");
export const mountRecords = (effect: Effect) => answer([effect], "mountList").mounts;
export const resolvedEdits = (effect: Effect) => answer([effect], "resolvedEdits").prefix;

export function children(effect: Effect): Array<DirectoryEntry> {
  return answer([effect], "childMounts").entries;
}

export type Revoked = ReturnType<typeof revoked>;
