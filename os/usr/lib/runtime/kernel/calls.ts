import type {
  CustomMount,
  DirectoryEntry,
  Edit,
  Effect,
  FileInfo,
  Message,
  Provider,
} from "@packages/kernel";
import type { ask, Tag } from "~/usr/lib/runtime/package";

export type Port = Readonly<{
  run(message: Message): void;
  call<K extends Tag<Effect>>(message: Message, tag: K): ReturnType<typeof ask<Message, Effect, K>>;
}>;

export function resourceCalls({ run, call }: Port) {
  return {
    generated: () => call("generated", "generated").paths,
    mount: (path: string) => call({ mount: { path } }, "mounted").path,
    visible: (pid: number, path: string) =>
      call(
        {
          visible: {
            pid,
            path,
          },
        },
        "visible",
      ).visible,
    resolve: (pid: number, path: string, isWrite: boolean) =>
      call(
        {
          resolve: {
            pid,
            path,
            write: isWrite,
          },
        },
        "resolved",
      ).target,
    provide: (provider: Provider, owner: number) => {
      run({
        provide: {
          provider,
          owner,
        },
      });
    },
    withdraw: (name: string) => call({ withdraw: { name } }, "revoked"),
    release: (pid: number) => call({ release: { pid } }, "revoked"),
    reserve: (
      pid: number,
      name: string,
      reason: string,
      isFocused: boolean,
      hasActivation: boolean,
    ) =>
      call(
        {
          reserve: {
            pid,
            name,
            reason,
            focused: isFocused,
            activated: hasActivation,
          },
        },
        "reserved",
      ),
    deny: (id: number) => {
      run({ deny: { id } });
    },
    confirm: (id: number, isAllowed: boolean, isFocused: boolean) => {
      run({
        confirm: {
          id,
          allowed: isAllowed,
          focused: isFocused,
        },
      });
    },
    activate: (id: number) => {
      run({ activate: { id } });
    },
    valid: (id: number) => call({ valid: { id } }, "valid").valid,
    close: (id: number) => {
      run({ close: { id } });
    },
    stat: (path: string, info: FileInfo | undefined) =>
      call(
        {
          stat: {
            path,
            info,
          },
        },
        "info",
      ).info,
    list: (path: string, entries: Array<DirectoryEntry>) =>
      call(
        {
          list: {
            path,
            entries,
          },
        },
        "entries",
      ).entries,
    virtualFiles: (logs: ReadonlyArray<string>, boot: ReadonlyArray<string>) =>
      call(
        {
          virtualFiles: {
            logs: [...logs],
            boot: [...boot],
          },
        },
        "virtualFiles",
      ),
    snapshot: (rootBackend: string, isRootReadOnly: boolean, custom: ReadonlyArray<CustomMount>) =>
      call(
        {
          snapshot: {
            rootBackend,
            rootReadOnly: isRootReadOnly,
            custom: [...custom],
          },
        },
        "snapshot",
      ).state,
    resolveEdits: (pid: number, edits: ReadonlyArray<Edit>) =>
      call(
        {
          resolveEdits: {
            pid,
            edits: [...edits],
          },
        },
        "resolvedEdits",
      ),
  };
}
