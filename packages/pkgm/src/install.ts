import { canonicalBytes, checked, readChecked, type Files } from '../../foundation/src/index.ts';
import { lockSchema, type CatalogEntry, type Lock } from './schema.ts';
import { dependencyOrder, packageKey } from './lock.ts';

export interface Installation {
  readonly artifacts: Files;
  readonly files: Files;
}
export type Download = (item: CatalogEntry) => Promise<Response>;
async function download(item: CatalogEntry): Promise<Response> {
  return fetch(item.url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
}
export async function install(
  input: Lock,
  archive: Files,
  fetchPackage: Download = download,
): Promise<Installation> {
  const lock = lockSchema.parse(input);
  const artifacts = new Map<string, Uint8Array>();
  const files = new Map<string, Uint8Array>();
  const packages = dependencyOrder(lock.packages);
  for (const item of packages) {
    const archived = archive.get(item.sha256) ?? artifacts.get(item.sha256);
    const bytes = archived
      ? await checked(archived, item)
      : await readChecked(await fetchPackage(item), item);
    artifacts.set(item.sha256, bytes);
  }
  for (const app of lock.apps) {
    const item = packages.find((candidate) => packageKey(candidate) === app.package);
    if (!item || item.format === 'js-module' || !item.commands.includes(app.command)) {
      throw new Error('UNRESOLVED_APP');
    }
    const path = `/usr/share/applications/${item.id}.json`;
    files.set(
      path,
      canonicalBytes({
        ...app,
        id: item.id,
        stub: item.stub,
        uses: item.uses,
        version: item.version,
        sha256: item.sha256,
      }),
    );
  }
  files.set('/var/lib/pkg/index.json', canonicalBytes(packages));
  return { artifacts, files };
}
