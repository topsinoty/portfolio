import { canonicalBytes } from "@packages/core";
import { create } from "../build/index.js";
import { lockSchema, type CatalogEntry, type Distro, type Lock } from "./schema.ts";

const instance = create({});

export function packageKey({ id, version }: Pick<CatalogEntry, "id" | "version">): string {
  const [effect] = instance.step({
    id,
    version,
    type: "packageKey",
  });

  if (effect?.type !== "packageKey") {
    throw new Error("PKGM_NO_KEY");
  }

  return effect.key;
}

export function resolveLock(
  kind: Lock["kind"],
  selection: Distro,
  catalog: Array<CatalogEntry>,
): Lock {
  const effects = instance.step({
    type: "resolve",
    request: JSON.stringify({
      kind,
      selection,
      catalog,
    }),
  });

  const effect = effects[0];

  if (effect?.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect?.type !== "resolved") {
    throw new Error("PKGM_NO_RESULT");
  }

  return lockSchema.parse(JSON.parse(effect.result));
}

export function lockBytes(lock: Lock): Uint8Array<ArrayBuffer> {
  return canonicalBytes(lock);
}

export function verifyLock(bytes: Uint8Array, expected: Lock): Lock {
  const [effect] = instance.step({
    type: "verifyLock",
    expected: JSON.stringify(expected),
    bytes: [...bytes],
  });

  if (effect?.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect?.type !== "parsed" || !("lock" in effect.item)) {
    throw new Error("PKGM_NO_RESULT");
  }

  return effect.item.lock;
}
