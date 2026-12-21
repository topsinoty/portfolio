import type { Installation, ArtifactSource } from "./types.ts";
import { checked, readChecked, sequence, type Files } from "@packages/core";
import { create } from "../build/index.js";
import { installPlanSchema, lockSchema, type Lock } from "./schema.ts";

export async function install(
  input: Lock,
  archive: Files,
  source: ArtifactSource,
): Promise<Installation> {
  const lock = lockSchema.parse(input);
  const artifacts = new Map<string, Uint8Array>();
  const files = new Map<string, Uint8Array>();
  const packages = lock.packages;

  await sequence(packages, async (item) => {
    const archived = archive.get(item.sha256) ?? artifacts.get(item.sha256);

    const bytes = archived
      ? await checked(archived, item)
      : await readChecked(await source.download(item), item);

    artifacts.set(item.sha256, bytes);
  });

  const instance = create({});

  const effects = instance.step({
    type: "installPlan",
    request: JSON.stringify(lock),
  });

  const effect = effects[0];

  if (effect?.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect?.type !== "planned") {
    throw new Error("PKGM_NO_PLAN");
  }

  const generated = installPlanSchema.parse(JSON.parse(effect.result));

  for (const [path, content] of generated) {
    files.set(path, new TextEncoder().encode(content));
  }

  return {
    artifacts,
    files,
  };
}
