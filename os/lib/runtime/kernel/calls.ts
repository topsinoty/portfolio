import type { os } from "@packages/kernel";
import type { findTagged } from "~/lib/runtime/package";
import type { Provider } from "~/lib/runtime/kernel/types";
import { edited, editOf, type Edit } from "~/lib/runtime/filesystem/edits";

export function flatten({ info, handles }: os.Process) {
  return {
    ...info,
    handles,
  };
}

export type Port = Readonly<{
  run(message: os.Message): void;
  call<Tag extends os.Effect["tag"]>(
    message: os.Message,
    tag: Tag,
  ): ReturnType<typeof findTagged<os.Effect, Tag>>;
}>;

export function resourceCalls({ run, call }: Port) {
  return {
    generated: () => call({ tag: "generated" }, "generated").val,
    mount: (path: string) =>
      call(
        {
          tag: "mount",
          val: path,
        },
        "mounted",
      ).val,
    visible: (pid: number, path: string) =>
      call(
        {
          tag: "visible",
          val: {
            pid,
            path,
          },
        },
        "visible",
      ).val,
    resolve: (pid: number, path: string, isWrite: boolean) =>
      call(
        {
          tag: "resolve",
          val: {
            pid,
            path,
            write: isWrite,
          },
        },
        "resolved",
      ).val,
    provide: (
      { name, version, provider, access, exclusive = false, device }: Provider,
      owner: number,
    ) => {
      run({
        tag: "provide",
        val: {
          provider: {
            name,
            version,
            provider,
            access,
            exclusive,
            ...(device !== undefined && { device }),
          },
          owner,
        },
      });
    },
    withdraw: (name: string) =>
      call(
        {
          tag: "withdraw",
          val: name,
        },
        "revoked",
      ).val,
    release: (pid: number) =>
      call(
        {
          tag: "release",
          val: pid,
        },
        "revoked",
      ).val,
    reserve: (
      pid: number,
      name: string,
      reason: string,
      isFocused: boolean,
      hasActivation: boolean,
    ) =>
      call(
        {
          tag: "reserve",
          val: {
            pid,
            name,
            reason,
            focused: isFocused,
            activated: hasActivation,
          },
        },
        "reserved",
      ).val,
    deny: (id: number) => {
      run({
        tag: "deny",
        val: id,
      });
    },
    confirm: (id: number, isAllowed: boolean, isFocused: boolean) => {
      run({
        tag: "confirm",
        val: {
          id,
          allowed: isAllowed,
          focused: isFocused,
        },
      });
    },
    activate: (id: number) => {
      run({
        tag: "activate",
        val: id,
      });
    },
    valid: (id: number) =>
      call(
        {
          tag: "valid",
          val: id,
        },
        "valid",
      ).val,
    close: (id: number) => {
      run({
        tag: "close",
        val: id,
      });
    },
    stat: (path: string, info: os.FileInfo | undefined) =>
      call(
        {
          tag: "stat",
          val: {
            path,
            ...(info && { info }),
          },
        },
        "info",
      ).val,
    list: (path: string, entries: Array<os.DirectoryEntry>) =>
      call(
        {
          tag: "list",
          val: {
            path,
            entries,
          },
        },
        "entries",
      ).val,
    virtualFiles: (logs: ReadonlyArray<string>, boot: ReadonlyArray<string>) =>
      call(
        {
          tag: "virtual-files",
          val: {
            logs: [...logs],
            boot: [...boot],
          },
        },
        "virtual-files",
      ).val,
    snapshot: (
      rootBackend: string,
      isRootReadOnly: boolean,
      custom: ReadonlyArray<os.CustomMount>,
    ) => {
      const state = call(
        {
          tag: "snapshot",
          val: {
            rootBackend,
            rootReadOnly: isRootReadOnly,
            custom: [...custom],
          },
        },
        "snapshot",
      ).val;

      return {
        ...state,
        processes: state.processes.map((process) => flatten(process)),
      };
    },
    resolveEdits: (pid: number, edits: ReadonlyArray<Edit>) => {
      const { prefix, edits: resolved } = call(
        {
          tag: "resolve-edits",
          val: {
            pid,
            edits: edits.map((edit) => edited(edit)),
          },
        },
        "resolved-edits",
      ).val;

      return {
        prefix,
        edits: resolved.map((edit) => editOf(edit)),
      };
    },
  };
}
