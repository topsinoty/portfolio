import { createLogBuffer } from "@packages/core";
import { createFs, createOverlay, memoryBase } from "@packages/fs";
import { localProgramHost } from "./host.ts";
import { kernelCore } from "./kernel.ts";
import type { KernelOptions, Schedule } from "./types.ts";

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
