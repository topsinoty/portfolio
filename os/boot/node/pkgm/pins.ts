import { readFile } from "node:fs/promises";
import { parse } from "smol-toml";
import { create } from "@packages/pkgm/build/index.js";

const pkgm = create({});
function comparePaths(left: string, right: string): number { return left.localeCompare(right); }
function encode(value: string): Uint8Array<ArrayBuffer> { return new TextEncoder().encode(value); }
function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> { return encode(JSON.stringify(value)); }
async function sha256(bytes: Uint8Array): Promise<string> { const d=await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function fingerprint(bytes: Uint8Array){ return { size: bytes.byteLength, sha256: await sha256(bytes) }; }
async function checked(bytes: Uint8Array, expected:{size:number;sha256:string}){ const a=await fingerprint(bytes); if(a.size!==expected.size||a.sha256!==expected.sha256) throw new Error('SHA_MISMATCH'); return new Uint8Array(bytes); }
async function sequence<T>(items: Iterable<T>, run:(item:T)=>Promise<void>){ for(const item of items) await run(item); }
function parsePkg(kind:string, input:unknown){ const [e]=pkgm.step({type:'parse',kind,value:JSON.stringify(input)} as never); if(e?.type!=='parsed') throw new Error(`Invalid ${kind}`); return (e as any).item[kind]; }
const catalogSchema={parse:(input:unknown)=>({packages:(input as any).packages.map((x:unknown)=>parsePkg('catalogEntry',x))})};
const distroSchema={parse:(input:unknown)=>parsePkg('distro',input)};
const lockSchema={parse:(input:unknown)=>parsePkg('lock',input)};
function lockBytes(lock:unknown){ return canonicalBytes(lock); }
function packageKey(value:{id:string;version:string}){ const [e]=pkgm.step({id:value.id,version:value.version,type:'packageKey'} as never); if(e?.type!=='packageKey') throw new Error('PKGM_NO_KEY'); return (e as any).key; }
function resolveLock(kind:string, selection:unknown, catalog:unknown[]){ const [e]=pkgm.step({type:'resolve',request:JSON.stringify({kind,selection,catalog})} as never); if(e?.type==='failed') throw new Error((e as any).error); if(e?.type!=='resolved') throw new Error('PKGM_NO_RESULT'); return lockSchema.parse(JSON.parse((e as any).result)); }
function verifyLock(bytes:Uint8Array, expected:unknown){ const [e]=pkgm.step({type:'verifyLock',expected:JSON.stringify(expected),bytes:[...bytes]} as never); if(e?.type==='failed') throw new Error((e as any).error); if(e?.type!=='verified') throw new Error('PKGM_NO_LOCK'); return lockSchema.parse(JSON.parse((e as any).result)); }
type CatalogEntry = any;
type Descriptor = any;
import { compilePackage, descriptors } from "./compile.ts";

const catalogPath = "os/etc/catalog.json";
const repository = "topsinoty/portfolio";

export async function publishedEntry(
  item: Descriptor,
  bytes: Uint8Array,
  commit: string,
): Promise<CatalogEntry> {
  const tag = `package-${packageKey(item)}`;

  return {
    ...item,
    commit,
    url: `https://github.com/${repository}/releases/download/${tag}/package.bin`,
    repo: repository,
    ...(await fingerprint(bytes)),
  };
}

export async function installedArtifact(item: CatalogEntry, directory = "node_modules/@packages") {
  const bytes = await readFile(`${directory}/${item.id}/${item.entry}`);

  return checked(bytes, item);
}

async function sources(commits?: Readonly<Record<string, string>>) {
  const text = await readFile(catalogPath, "utf8");
  const catalog = catalogSchema.parse(JSON.parse(text)).packages;
  const local = await descriptors();
  const external = catalog.filter((entry) => entry.repo !== repository);
  const all = [...local, ...external];
  const archive = new Map<string, Uint8Array>();

  const compiled = await Promise.all(
    local.map(async (item) => {
      if (external.some(({ id }) => id === item.id)) {
        throw new Error(`Package is both installed and local: ${item.id}`);
      }

      const pinned = catalog.find((candidate) => packageKey(candidate) === packageKey(item));
      const commit = commits ? commits[item.id] : pinned?.commit;

      if (!commit) {
        throw new Error(`Unlisted package: ${item.id}. Commit the package and run pnpm lock.`);
      }

      const bytes = await compilePackage(item, all);
      const entry = await publishedEntry(item, bytes, commit);

      archive.set(entry.sha256, bytes);

      return entry;
    }),
  );

  const packages = [...compiled, ...external].toSorted((a, b) =>
    comparePaths(packageKey(a), packageKey(b)),
  );

  return {
    packages,
    archive,
  };
}

export async function resolvePackages(commits?: Readonly<Record<string, string>>) {
  const { packages, archive } = await sources(commits);
  const source = await readFile("os/etc/distro.toml", "utf8");
  const distro = distroSchema.parse(parse(source));
  const build = resolveLock("build", distro, packages);
  const browser = resolveLock("browser", distro, packages);

  await sequence([...build.packages, ...browser.packages], async (item) => {
    if (!archive.has(item.sha256)) {
      archive.set(item.sha256, await installedArtifact(item));
    }
  });

  return {
    packages,
    build,
    browser,
    archive,
    pins: new Map([
      ["/catalog.json", canonicalBytes({ packages })],
      ["/build.lock", lockBytes(build)],
      ["/packages.lock", lockBytes(browser)],
    ]),
  };
}

export async function preparePackages() {
  const { packages, build, browser, archive, pins } = await resolvePackages();
  const actual = await readFile(catalogPath);

  if (!actual.equals(pins.get("/catalog.json") ?? new Uint8Array())) {
    throw new Error("Stale catalog. Run pnpm lock after committing package changes.");
  }

  verifyLock(await readFile("os/etc/build.lock"), build);
  const browserLock = await readFile("os/etc/packages.lock");

  if (browserLock.byteLength === 0) {
    return {
      packages,
      archive,
      build,
      browser: {
        ...browser,
        packages: [],
        apps: [],
      },
    };
  }

  verifyLock(browserLock, browser);

  return {
    packages,
    archive,
    build,
    browser,
  };
}
