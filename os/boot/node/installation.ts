import { create } from "@packages/pkgm/build/index.js";
import { parse as parseToml } from "smol-toml";

type Files = ReadonlyMap<string, Uint8Array>;
type Lock = any;
const pkgm = create({});
function decode(value: Uint8Array): string { return new TextDecoder().decode(value); }
function encode(value: string): Uint8Array<ArrayBuffer> { return new TextEncoder().encode(value); }
async function sha256(bytes: Uint8Array): Promise<string> { const d=await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function checked(bytes: Uint8Array, expected:{size:number;sha256:string}){ const a={size:bytes.byteLength,sha256:await sha256(bytes)}; if(a.size!==expected.size||a.sha256!==expected.sha256) throw new Error('SHA_MISMATCH'); return new Uint8Array(bytes); }
async function readChecked(response: Response, expected:{size:number;sha256:string}){ if(!response.ok) throw new Error(`PACKAGE_FETCH_FAILED: ${String(response.status)}`); return checked(new Uint8Array(await response.arrayBuffer()), expected); }
async function sequence<T>(items: Iterable<T>, run:(item:T)=>Promise<void>){ for(const item of items) await run(item); }
const archiveOnly = { download(){ throw new Error('Missing file in the release archive.'); } };
function parseDefinition(contract: string, text: string) {
  const spec = parseToml(text);
  const [effect] = pkgm.step({ type: 'validate', kind: 'definition', value: JSON.stringify({ contract, spec }) } as never);
  if((effect as any)?.type !== 'validated' || !(effect as any).valid) throw new Error(`INCOMPATIBLE: ${contract}`);
  return spec as any;
}
async function install(input:any, archive:Files, source:any){
  const lock = input;
  const artifacts = new Map<string, Uint8Array>();
  const files = new Map<string, Uint8Array>();
  await sequence(lock.packages, async (item:any) => {
    const archived = archive.get(item.sha256) ?? artifacts.get(item.sha256);
    const bytes = archived ? await checked(archived, item) : await readChecked(await source.download(item), item);
    artifacts.set(item.sha256, bytes as Uint8Array);
  });
  const [effect] = pkgm.step({ type: 'installPlan', request: JSON.stringify(lock) } as never);
  if((effect as any)?.type === 'failed') throw new Error((effect as any).error);
  if((effect as any)?.type !== 'planned') throw new Error('PKGM_NO_PLAN');
  const generated = JSON.parse((effect as any).result) as Array<[string,string]>;
  for (const [path, content] of generated) files.set(path, encode(content));
  return { artifacts, files };
}
import { distroCommands } from "~/usr/lib/commands";
import type { Binding } from "~/usr/lib/command";
import {
  base,
  desktop,
  essential,
  workstation,
  makePlan,
  runtimeRoot,
} from "~/usr/lib/runtime/distro";
import { compiler } from "~/boot/node/executables";

export async function installation(
  lock: Lock,
  archive: Files,
  os: Files,
  isWanted: (command: Binding) => boolean = () => true,
) {
  const { files, artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";
  const commands = distroCommands().keys().filter(isWanted).toArray();

  function source(path: string) {
    const bytes = os.get(path);

    if (!bytes) {
      throw new Error(`NOT_FOUND: ${path}`);
    }

    return decode(bytes);
  }

  const plan = makePlan({
    commands,
    system: source("/etc/os.toml"),
    packages: lock.packages,
    components: isBuild ? base : desktop,
    services: isBuild
      ? {
          ...essential,
          "site@1": "platform",
        }
      : workstation,
    definition: (name) => parseDefinition(name, source(`/usr/share/interfaces/${name}.toml`)),
  });

  await builder.library(lock, artifacts);
  const command = await builder.entry(`${runtimeRoot}/command.ts`);

  await builder.program(plan.kernel.path);

  await Promise.all(
    plan.programs.map(async (item) => {
      await builder.program(item.path, item.kind === "command" ? command : undefined, item.globals);
    }),
  );

  return {
    plan,
    files,
    artifacts,
    archive: builder.archive(),
    records: builder.records,
  };
}
