import type { ArtifactSource } from "./install.ts";

export const remoteArtifacts: ArtifactSource = {
  download(item) {
    return fetch(item.url, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
  },
};

export const archiveOnly: ArtifactSource = {
  download() {
    throw new Error("Missing file in the release archive.");
  },
};
