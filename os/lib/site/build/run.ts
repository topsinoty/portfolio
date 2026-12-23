import { site } from "@packages/site-build";
import type { Files, Plain } from "~/lib/runtime/core";
import { profilesOf, type Profiles } from "~/lib/runtime/release";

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
