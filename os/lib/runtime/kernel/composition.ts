import { createLogBuffer } from "~/lib/runtime/core/log";
import { createFs, createOverlay, memoryBase } from "~/lib/runtime/filesystem";
import { localProgramHost } from "~/lib/runtime/kernel/host";
import { kernelCore } from "~/lib/runtime/kernel/kernel";
import type { KernelOptions, Schedule } from "~/lib/runtime/kernel/types";

export const defaultHome = "/home/visitor";

export const schedule: Schedule = (run, delay) => {
  const timer = setTimeout(run, delay);

  return () => {
    clearTimeout(timer);
  };
};

export function createKernel(options: KernelOptions = {}) {
  return kernelCore({
    logs: createLogBuffer(),
    programs: [],
    providers: [],
    bootLog: [],
    clock: Date.now,
    schedule,
    readyMs: 10_000,
    stopMs: 2000,
    retainMs: 60_000,
    home: defaultHome,
    version: "local",
    virtual: (files, directories) =>
      createOverlay(memoryBase(files, directories), { readOnly: true }),
    ...options,
    host: options.host ?? localProgramHost(),
    fs: options.fs ?? createFs(),
  });
}
