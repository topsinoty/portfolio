import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPrompt } from '../src/index.ts';

void test('prompt renders configured modules from measured state', () => {
  const prompt = createPrompt('format = "{cwd} {branch} {status}"');
  assert.equal(
    prompt.render({ cwd: '/home/visitor', branch: 'main', status: 'clean' }),
    '/home/visitor main clean',
  );
});

void test('prompt names unavailable values instead of inventing them', () => {
  const prompt = createPrompt('format = "{cwd} {memory}"');
  assert.equal(prompt.render({ cwd: '/' }), '/ unknown');
});

void test('prompt treats dollar signs as data', () => {
  const prompt = createPrompt('format = "{cwd}"');
  assert.equal(prompt.render({ cwd: '/$&' }), '/$&');
});
