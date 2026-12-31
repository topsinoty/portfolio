import { origin } from "os:process/process@0.7.0";

const retention = 1024;
const log: Array<{ origin: string; tick: bigint; category: string; detail: string }> = [];

function record(category: string, detail: string) {
  const found = origin();

  log.push({ origin: found.process, tick: found.tick, category, detail });
  log.splice(0, log.length - retention);
}

export const journal = { record };
