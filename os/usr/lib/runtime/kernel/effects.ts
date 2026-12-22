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

type Instance = ReturnType<typeof create>;

export function receive(instance: ReturnType<typeof create>, message: Message): Effect {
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
  const effect = receive(instance, {
    hostPolicy: {
      source,
      kind,
      name,
    },
  });

  if (typeof effect !== "string" && "hostPolicy" in effect) {
    return effect.hostPolicy.policy;
  }

  throw new Error("INVALID_EFFECT");
}

export function event(
  instance: Instance,
  kind: EventKind,
  pid: number,
  result?: Exit,
): SystemEvent {
  const effect = receive(instance, {
    event: {
      kind,
      pid,
      ...(result && { result }),
    },
  });

  if (typeof effect !== "string" && "event" in effect) {
    return effect.event.event;
  }

  throw new Error("INVALID_EFFECT");
}

export function sequence(instance: Instance) {
  const effect = receive(instance, "sequence");

  if (typeof effect !== "string" && "sequence" in effect) {
    return effect.sequence.value;
  }

  throw new Error("INVALID_EFFECT");
}

export function spawned(effect: Effect) {
  if (typeof effect !== "string" && "spawned" in effect) {
    return effect.spawned.details;
  }

  throw new Error("INVALID_EFFECT");
}

export function processes(effect: Effect) {
  if (typeof effect !== "string" && "processes" in effect) {
    return effect.processes.items;
  }

  throw new Error("INVALID_EFFECT");
}

export function stopped(effect: Effect) {
  if (typeof effect !== "string" && "stopped" in effect) {
    return effect.stopped.children;
  }

  throw new Error("INVALID_EFFECT");
}

export function waited(effect: Effect) {
  if (typeof effect !== "string" && "waited" in effect) {
    return effect.waited.outcome;
  }

  throw new Error("INVALID_EFFECT");
}

export function isRetained(effect: Effect) {
  if (typeof effect !== "string" && "completed" in effect) {
    return effect.completed.retain;
  }

  throw new Error("INVALID_EFFECT");
}

export function cwd(effect: Effect) {
  if (typeof effect !== "string" && "cwd" in effect) {
    return effect.cwd.path;
  }

  throw new Error("INVALID_EFFECT");
}

export function generated(effect: Effect) {
  if (typeof effect !== "string" && "generated" in effect) {
    return effect.generated.paths;
  }

  throw new Error("INVALID_EFFECT");
}

export function isVisible(effect: Effect) {
  if (typeof effect !== "string" && "visible" in effect) {
    return effect.visible.visible;
  }

  throw new Error("INVALID_EFFECT");
}

export function resolved(effect: Effect) {
  if (typeof effect !== "string" && "resolved" in effect) {
    return effect.resolved.prefix;
  }

  throw new Error("INVALID_EFFECT");
}

export function revoked(effect: Effect) {
  if (typeof effect !== "string" && "revoked" in effect) {
    return effect.revoked;
  }

  throw new Error("INVALID_EFFECT");
}

export function reserved(effect: Effect): Readonly<{ id: number; reason: string }> {
  if (typeof effect !== "string" && "reserved" in effect) {
    return effect.reserved;
  }

  throw new Error("INVALID_EFFECT");
}

export function isValid(effect: Effect) {
  if (typeof effect !== "string" && "valid" in effect) {
    return effect.valid.valid;
  }

  throw new Error("INVALID_EFFECT");
}

export function isReady(effect: Effect) {
  if (typeof effect !== "string" && "ready" in effect) {
    return effect.ready.changed;
  }

  throw new Error("INVALID_EFFECT");
}

export function isTimedOut(effect: Effect) {
  if (typeof effect !== "string" && "timedOut" in effect) {
    return effect.timedOut.timedOut;
  }

  throw new Error("INVALID_EFFECT");
}

export function interfaces(effect: Effect) {
  if (typeof effect !== "string" && "interfaces" in effect) {
    return effect.interfaces.records;
  }

  throw new Error("INVALID_EFFECT");
}

export function children(effect: Effect): Array<DirectoryEntry> {
  if (typeof effect !== "string" && "childMounts" in effect) {
    return effect.childMounts.entries;
  }

  throw new Error("INVALID_EFFECT");
}

export function virtualFiles(effect: Effect) {
  if (typeof effect !== "string" && "virtualFiles" in effect) {
    return effect.virtualFiles;
  }

  throw new Error("INVALID_EFFECT");
}

export function mountRecords(effect: Effect) {
  if (typeof effect !== "string" && "mountList" in effect) {
    return effect.mountList.mounts;
  }

  throw new Error("INVALID_EFFECT");
}

export function resolvedEdits(effect: Effect) {
  if (typeof effect !== "string" && "resolvedEdits" in effect) {
    return effect.resolvedEdits.prefix;
  }

  throw new Error("INVALID_EFFECT");
}

export type Revoked = ReturnType<typeof revoked>;
