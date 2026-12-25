export const releasesFolder = "/releases/";

export const releaseFiles = {
  boot: "/boot.js",
  host: "/_hosts/host.js",
  runtime: "/_runtime.json",
};

export const modulesFolder = "/_modules";

export function releaseRoot(release: string) {
  return `${releasesFolder}${encodeURIComponent(release)}`;
}

export function moduleUrl(label: string) {
  return `${modulesFolder}${label}.js`;
}
