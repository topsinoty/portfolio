import { canonicalBytes, decode } from "@packages/core";
import { create } from "../build/index.js";
import {
  catalogSchema,
  distroSchema,
  lockSchema,
  type CatalogEntry,
  type Distro,
  type Lock,
} from "./schema.ts";

export function packageKey(item: Pick<CatalogEntry, "id" | "version">): string {
  return `${item.id}@${item.version}`;
}

export function resolveLock(
  kind: Lock["kind"],
  selection: Distro,
  catalog: Array<CatalogEntry>,
): Lock {
  const distro = distroSchema.parse(selection);
  const { packages } = catalogSchema.parse({ packages: catalog });
  const instance = create({});

  const effects = instance.step({
    type: "resolve",
    request: JSON.stringify({
      kind,
      selection: distro,
      catalog: packages,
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
  const actual = decode(bytes);

  if (decode(lockBytes(expected)) !== actual) {
    throw new Error(`STALE_LOCK: ${expected.kind}`);
  }

  return lockSchema.parse(JSON.parse(actual));
}
