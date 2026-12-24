import { site } from "@packages/site-build";
import type { Files, Plain } from "~/lib/runtime/core";

export type Profiles = "all" | ReadonlyArray<string>;

function profilesOf(profiles: Profiles): site.BuildOptions["profiles"] {
  return profiles === "all"
    ? { tag: "all" }
    : {
        tag: "only",
        val: [...profiles],
      };
}

export type BuildOptions = Omit<Plain<site.BuildOptions>, "profiles"> &
  Readonly<{ profiles: Profiles }>;

export function build(files: Files, options: BuildOptions) {
  const [effect] = site.Instance.create().step({
    tag: "build",
    val: {
      files: [...files],
      options: {
        ...options,
        profiles: profilesOf(options.profiles),
        sourceDateEpoch: BigInt(options.sourceDateEpoch),
        features: Object.entries(options.features),
      },
    },
  });

  if (!effect) {
    throw new Error("The site-build package gave no answer");
  }

  return {
    ...effect.val,
    files: new Map(effect.val.files),
  };
}
