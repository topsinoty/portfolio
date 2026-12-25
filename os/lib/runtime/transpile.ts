import { transpile as native } from "@modules/transpile@1";
import { findTagged } from "~/lib/runtime/package";

const instance = native.Instance.create();

export function transpile(component: Uint8Array): string {
  const effects = instance.step({ tag: "transpile", val: component });
  const failed = effects.find((effect) => effect.tag === "failed");

  if (failed) {
    throw new Error(failed.val);
  }

  return findTagged(effects, "transpiled").val;
}
