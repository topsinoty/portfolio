import { Liquid } from 'liquidjs';
import { marked } from 'marked';
import { parse as parseToml } from 'smol-toml';
import { canonicalize } from 'json-canonicalize';

export interface BuildOptions {
  profiles: 'all' | string[];
  sourceDateEpoch: number;
  releaseId: string;
  origin: string;
  base: string;
  features: Record<string, boolean>;
}

export interface Diagnostic {
  code: string;
  severity: 'error' | 'warning';
  path: string;
  message: string;
  line?: number;
  column?: number;
}

export type BuildResult =
  | { ok: true; files: Map<string, Uint8Array>; diagnostics: Diagnostic[] }
  | { ok: false; diagnostics: Diagnostic[] };

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const contentRoot = '/srv/site/content/';
const templatePath = '/srv/site/templates/index.liquid';

function error(code: string, path: string, message: string): BuildResult {
  return { ok: false, diagnostics: [{ code, severity: 'error', path, message }] };
}

function safeText(value: Uint8Array, path: string): string {
  if (value.byteLength > 2_000_000) {
    throw new Error(`${path}: input exceeds 2 MB`);
  }
  return decoder.decode(value).replaceAll('\r\n', '\n');
}

function safeMarkdown(input: string): string {
  if (/<\/?[a-z][^>]*>/i.test(input)) {
    throw new Error('Raw HTML is forbidden in Markdown');
  }
  if (/\]\((?!https:\/\/|mailto:|\/)[^)]+\)/i.test(input)) {
    throw new Error('Unsupported Markdown link');
  }
  return marked.parse(input, { async: false });
}

function comparePaths(a: string, b: string): number {
  if (a < b) {return -1;}
  if (a > b) {return 1;}
  return 0;
}

function parseProjects(snapshot: ReadonlyMap<string, Uint8Array>, base: string): { id: string; title: string; body: string; href: string }[] {
  const projects: { id: string; title: string; body: string; href: string }[] = [];
  const ids = new Set<string>();
  for (const [path, bytes] of [...snapshot].sort(([a], [b]) => comparePaths(a, b))) {
    if (!path.startsWith(`${contentRoot}projects/`) || !path.endsWith('.md')) {continue;}
    const source = safeText(bytes, path);
    const match = /^\+\+\+\n([\s\S]*?)\n\+\+\+\n([\s\S]*)$/.exec(source);
    if (!match) {throw new Error(`E_PARSE:${path}: Project needs TOML front matter`);}
    const front: unknown = parseToml(match[1] ?? '');
    if (!front || typeof front !== 'object' || !('id' in front) || typeof front.id !== 'string' || !('title' in front) || typeof front.title !== 'string') {throw new Error(`E_SCHEMA:${path}: Project id and title are required`);}
    if (ids.has(front.id)) {throw new Error(`E_REF:${path}: Duplicate project ID: ${front.id}`);}
    ids.add(front.id);
    projects.push({ id: front.id, title: front.title, body: safeMarkdown(match[2] ?? ''), href: `${base}projects/${encodeURIComponent(front.id)}/` });
  }
  return projects;
}

export async function build(snapshot: ReadonlyMap<string, Uint8Array>, options: BuildOptions): Promise<BuildResult> {
  if (snapshot.size > 2000) {
    return error('E_LIMIT', '/', 'Too many input files');
  }
  const total = [...snapshot.values()].reduce((sum, bytes) => sum + bytes.byteLength, 0);
  if (total > 32_000_000) {
    return error('E_LIMIT', '/', 'Input exceeds 32 MB');
  }
  if (!options.base.startsWith('/') || !options.base.endsWith('/') || options.base.includes('..')) {
    return error('E_PATH', options.base, 'Invalid output base');
  }
  const siteBytes = snapshot.get(`${contentRoot}site.json`);
  const templateBytes = snapshot.get(templatePath);
  if (!siteBytes || !templateBytes) {
    return error('E_MISSING', !siteBytes ? `${contentRoot}site.json` : templatePath, 'Required file is missing');
  }
  try {
    const site: unknown = JSON.parse(safeText(siteBytes, `${contentRoot}site.json`));
    if (!site || typeof site !== 'object' || !('name' in site) || typeof site.name !== 'string') {
      return error('E_SCHEMA', `${contentRoot}site.json`, 'Site name is required');
    }
    const projects = parseProjects(snapshot, options.base);
    const engine = new Liquid({ strictVariables: true, strictFilters: true, cache: false });
    engine.registerFilter('markdown', (value: unknown) => safeMarkdown(String(value)));
    engine.registerFilter('canonical_json', (value: unknown) => canonicalize(value));
    const rendered: unknown = await engine.parseAndRender(safeText(templateBytes, templatePath), { site, projects, releaseId: options.releaseId, base: options.base });
    if (typeof rendered !== 'string') {return error('E_TEMPLATE', templatePath, 'Template returned no text');}
    const files = new Map<string, Uint8Array>([['/index.html', encoder.encode(rendered.replaceAll('\r\n', '\n'))]]);
    return { ok: true, files, diagnostics: [] };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Build failed';
    const match = /^(E_PARSE|E_SCHEMA|E_REF):([^:]+): (.*)$/.exec(message);
    return match ? error(match[1] ?? 'E_PARSE', match[2] ?? '/', match[3] ?? message) : error('E_PARSE', '/', message);
  }
}
