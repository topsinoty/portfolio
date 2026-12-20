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
  let htmlStart = input.indexOf('<');
  while (htmlStart !== -1) {
    const marker = input[htmlStart + (input[htmlStart + 1] === '/' ? 2 : 1)];
    if (marker && marker >= 'a' && marker <= 'z') {
      throw new Error('Raw HTML is forbidden in Markdown');
    }
    htmlStart = input.indexOf('<', htmlStart + 1);
  }
  let linkStart = input.indexOf('](');
  while (linkStart !== -1) {
    const targetStart = linkStart + 2;
    const targetEnd = input.indexOf(')', targetStart);
    const target = targetEnd === -1 ? '' : input.slice(targetStart, targetEnd);
    if (
      target &&
      !target.startsWith('https://') &&
      !target.startsWith('mailto:') &&
      !target.startsWith('/')
    ) {
      throw new Error('Unsupported Markdown link');
    }
    linkStart = input.indexOf('](', targetStart);
  }
  return marked.parse(input, { async: false });
}

function comparePaths(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

function parseProjects(
  snapshot: ReadonlyMap<string, Uint8Array>,
  base: string,
): { id: string; title: string; body: string; href: string }[] {
  const projects: { id: string; title: string; body: string; href: string }[] = [];
  const ids = new Set<string>();
  const ordered = [...snapshot].toSorted(([a], [b]) => comparePaths(a, b));
  for (const [path, bytes] of ordered) {
    if (!path.startsWith(`${contentRoot}projects/`) || !path.endsWith('.md')) {
      continue;
    }
    const source = safeText(bytes, path);
    const opening = '+++\n';
    if (!source.startsWith(opening)) {
      throw new Error(`E_PARSE:${path}: Project needs TOML front matter`);
    }
    const closing = '\n+++\n';
    const closingIndex = source.indexOf(closing, opening.length);
    if (closingIndex === -1) {
      throw new Error(`E_PARSE:${path}: Project needs TOML front matter`);
    }
    const front: unknown = parseToml(source.slice(opening.length, closingIndex));
    if (
      !front ||
      typeof front !== 'object' ||
      !('id' in front) ||
      typeof front.id !== 'string' ||
      !('title' in front) ||
      typeof front.title !== 'string'
    ) {
      throw new Error(`E_SCHEMA:${path}: Project id and title are required`);
    }
    if (ids.has(front.id)) {
      throw new Error(`E_REF:${path}: Duplicate project ID: ${front.id}`);
    }
    ids.add(front.id);
    projects.push({
      id: front.id,
      title: front.title,
      body: safeMarkdown(source.slice(closingIndex + closing.length)),
      href: `${base}projects/${encodeURIComponent(front.id)}/`,
    });
  }
  return projects;
}

export async function build(
  snapshot: ReadonlyMap<string, Uint8Array>,
  options: BuildOptions,
): Promise<BuildResult> {
  if (snapshot.size > 2000) {
    return error('E_LIMIT', '/', 'Too many input files');
  }
  const total = snapshot.values().reduce((sum, bytes) => sum + bytes.byteLength, 0);
  if (total > 32_000_000) {
    return error('E_LIMIT', '/', 'Input exceeds 32 MB');
  }
  if (!options.base.startsWith('/') || !options.base.endsWith('/') || options.base.includes('..')) {
    return error('E_PATH', options.base, 'Invalid output base');
  }
  const siteBytes = snapshot.get(`${contentRoot}site.json`);
  const templateBytes = snapshot.get(templatePath);
  if (!siteBytes || !templateBytes) {
    return error(
      'E_MISSING',
      siteBytes ? templatePath : `${contentRoot}site.json`,
      'Required file is missing',
    );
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
    const rendered: unknown = await engine.parseAndRender(safeText(templateBytes, templatePath), {
      site,
      projects,
      releaseId: options.releaseId,
      base: options.base,
    });
    if (typeof rendered !== 'string') {
      return error('E_TEMPLATE', templatePath, 'Template returned no text');
    }
    const files = new Map<string, Uint8Array>([
      ['/index.html', encoder.encode(rendered.replaceAll('\r\n', '\n'))],
    ]);
    return { ok: true, files, diagnostics: [] };
  } catch (error_) {
    const message = error_ instanceof Error ? error_.message : 'Build failed';
    const separator = message.indexOf(':');
    const detailSeparator = message.indexOf(': ', separator + 1);
    return separator > 0 && detailSeparator > separator
      ? error(
          message.slice(0, separator),
          message.slice(separator + 1, detailSeparator),
          message.slice(detailSeparator + 2),
        )
      : error('E_PARSE', '/', message);
  }
}
