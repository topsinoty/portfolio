import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from '../src/build.ts';

const encoder = new globalThis.TextEncoder();
const snapshot = new Map([
  [
    '/srv/site/content/site.json',
    encoder.encode('{"name":"Topsinoty","intro":"Fixture CV","projects":["browser-os"]}'),
  ],
  [
    '/srv/site/content/projects/browser-os.md',
    encoder.encode('+++\nid = "browser-os"\ntitle = "Browser OS"\n+++\nRuns in a browser.'),
  ],
  [
    '/srv/site/templates/index.liquid',
    encoder.encode(
      '<main><h1>{{ site.name }}</h1><button id="enter-system" hidden>Enter system</button><script type="module" src="{{ base }}system-entry.js"></script></main>',
    ),
  ],
]);

test('fixture CV is readable HTML with a click-only system entry', async () => {
  const result = await build(snapshot, {
    profiles: 'all',
    sourceDateEpoch: 0,
    releaseId: 'fixture',
    origin: 'https://example.test',
    base: '/',
    features: {},
  });
  assert.equal(result.ok, true);
  const html = new globalThis.TextDecoder().decode(result.files.get('/index.html'));
  assert.match(html, /Topsinoty/);
  assert.match(html, /id="enter-system" hidden/);
  assert.match(html, /type="module"/);
});
