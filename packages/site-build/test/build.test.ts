import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../src/index.ts';
import type { BuildOptions } from '../src/index.ts';

const encoder = new TextEncoder();
const snapshot = new Map([
  [
    '/srv/site/content/site.json',
    encoder.encode(
      JSON.stringify({ name: 'Fixture Person', intro: 'A fixture CV', projects: ['one'] }),
    ),
  ],
  [
    '/srv/site/content/projects/one.md',
    encoder.encode('+++\nid = "one"\ntitle = "First project"\n+++\nA **project**.'),
  ],
  [
    '/srv/site/templates/index.liquid',
    encoder.encode(
      '<!doctype html><title>{{ site.name }}</title><h1>{{ site.name }}</h1>{{ site.intro | markdown }}{% for project in projects %}<a href="{{ project.href }}">{{ project.title }}</a>{% endfor %}',
    ),
  ],
]);
const options: BuildOptions = {
  profiles: 'all',
  sourceDateEpoch: 0,
  releaseId: 'fixture',
  origin: 'https://example.test',
  base: '/',
  features: {},
};

void test('build renders deterministic bytes without changing the snapshot', async () => {
  const first = await build(snapshot, options);
  const second = await build(snapshot, options);
  assert.equal(first.ok, true);
  assert.deepEqual(first, second);
  assert.ok(new TextDecoder().decode(first.files.get('/index.html')).includes('Fixture Person'));
  assert.equal(snapshot.size, 3);
});

void test('build refuses duplicate project IDs with no output', async () => {
  const changed = new Map(snapshot);
  changed.set(
    '/srv/site/content/projects/two.md',
    encoder.encode('+++\nid = "one"\ntitle = "Other"\n+++\nText'),
  );
  const result = await build(changed, options);
  assert.equal(result.ok, false);
  assert.equal(result.diagnostics[0]?.code, 'E_REF');
  assert.equal('files' in result, false);
});
