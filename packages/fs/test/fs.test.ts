import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFs } from '../src/index.ts';

const bytes = (value: string) => new TextEncoder().encode(value);
const text = (value: Uint8Array | undefined) => new TextDecoder().decode(value);

void test('fs commits an atomic revision and keeps snapshots immutable', async () => {
  const fs = createFs({ '/etc/os.toml': bytes('memory = "16MB"') });
  const first = await fs.begin();
  first.write('/home/visitor/notes.txt', bytes('one'));
  const revision = await first.commit();
  const snapshot = await fs.snapshot(revision);

  const second = await fs.begin(revision);
  second.write('/home/visitor/notes.txt', bytes('two'));
  await second.commit();

  assert.equal(text(snapshot.read('/home/visitor/notes.txt')), 'one');
  assert.equal(snapshot.revision, revision);
});

void test('fs rejects a stale commit after another tab advances the revision', async () => {
  const fs = createFs();
  const first = await fs.begin();
  const second = await fs.begin();
  first.write('/home/visitor/a.txt', bytes('a'));
  await first.commit();
  await assert.rejects(second.commit(), { message: 'REVISION_CONFLICT' });
});
