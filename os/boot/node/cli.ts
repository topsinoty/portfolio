import { mkdir, writeFile } from "node:fs/promises";
import { json } from "node:stream/consumers";
import paths from "node:path";
import * as z from "zod/mini";
import { create } from "@packages/pkgm/build/index.js";

type Files = ReadonlyMap<string, Uint8Array>;
function isFilePath(value: string): boolean { return value.startsWith("/") || value.startsWith("./") || value.startsWith("../"); }
import { logger } from "./core";
const pkgm = create({});
const commitHash = { parse(value: string){ const [e]=pkgm.step({type:'validate',kind:'commitHash',value:JSON.stringify(value)} as never); if((e as any)?.type!=='validated'||!(e as any).valid) throw new Error('Invalid commitHash'); return value; } };
const archiveOnly = { download(){ throw new Error('Missing file in the release archive.'); } };
async function sha256(bytes: Uint8Array): Promise<string> { const d=await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function checked(bytes: Uint8Array, expected:{size:number;sha256:string}){ const a={size:bytes.byteLength,sha256:await sha256(bytes)}; if(a.size!==expected.size||a.sha256!==expected.sha256) throw new Error('SHA_MISMATCH'); return new Uint8Array(bytes); }
async function readChecked(response: Response, expected:{size:number;sha256:string}){ if(!response.ok) throw new Error(`PACKAGE_FETCH_FAILED: ${String(response.status)}`); return checked(new Uint8Array(await response.arrayBuffer()), expected); }
async function sequence<T>(items: Iterable<T>, run:(item:T)=>Promise<void>){ for(const item of items) await run(item); }
async function install(input:any, archive:Files, source:any){
  const lock=input; const artifacts=new Map<string,Uint8Array>(); const files=new Map<string,Uint8Array>();
  await sequence(lock.packages, async (item:any)=>{ const archived=archive.get(item.sha256) ?? artifacts.get(item.sha256); const bytes=archived?await checked(archived,item):await readChecked(await source.download(item),item); artifacts.set(item.sha256, bytes as Uint8Array); });
  const [effect]=pkgm.step({type:'installPlan',request:JSON.stringify(lock)} as never);
  if((effect as any)?.type==='failed') throw new Error((effect as any).error);
  if((effect as any)?.type!=='planned') throw new Error('PKGM_NO_PLAN');
  for(const [path,content] of JSON.parse((effect as any).result) as Array<[string,string]>) files.set(path,new TextEncoder().encode(content));
  return {artifacts,files};
}
import { preparePackages, releasePackage, resolvePackages } from "./pkgm";
import { sourceSchema } from "./release";
import { localOrigins, localServices, startOrigins } from "./site-worker";
import { buildSite, folder, runLine } from "~/boot/node";
import { schemaFiles } from "~/boot/node/schemas";

const [action = "", first = "", second = ""] = process.argv.slice(2);

async function emit(files: Files) {
  const directory = process.env["OUTPUT"];

  if (!directory) {
    throw new Error("Missing staging directory");
  }

  await Promise.all(
    files.entries().map(async ([name, bytes]) => {
      if (!isFilePath(name)) {
        throw new Error(`Invalid file path: ${name}`);
      }

      const file = paths.join(directory, name);

      await mkdir(paths.dirname(file), { recursive: true });
      await writeFile(file, bytes);
    }),
  );
}

switch (action) {
  case "build": {
    const source = sourceSchema.parse(await json(process.stdin));
    const { releaseId, files } = await buildSite(source, process.env);

    await emit(files);
    logger.info("Built release", releaseId, "with", files.size, "files");
    break;
  }

  case "serve": {
    const services = await localServices(await folder("dist"));

    await startOrigins(services.handlers);
    logger.info(`CV available at ${localOrigins.site}`);
    break;
  }

  case "sh": {
    process.exitCode = await runLine("os", first, process.stdout);
    break;
  }

  case "schemas": {
    await emit(await schemaFiles());
    break;
  }

  case "package": {
    await emit(await releasePackage(first, commitHash.parse(second)));
    break;
  }

  case "lock": {
    const commits = z.record(z.string(), commitHash).parse(await json(process.stdin));
    const { pins } = await resolvePackages(commits);

    await emit(pins);
    break;
  }

  case "validate": {
    const { archive, build, browser, packages } = await preparePackages();

    logger.info(packages.length, "descriptors and public interface exports verified");

    await Promise.all(
      [build, browser].map(async (lock) => {
        const result = await install(lock, archive, archiveOnly);

        logger.info(lock.kind, result.artifacts.size, "verified artifacts");
      }),
    );

    break;
  }

  default: {
    throw new Error("Unknown host operation");
  }
}
