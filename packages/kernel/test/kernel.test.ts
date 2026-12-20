import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKernel } from '../src/index.ts';

void test('kernel owns process IDs, mounts and interface cleanup', () => {
  const kernel = createKernel();
  const pid = kernel.spawn({ name: 'shell', command: 'shell' });
  kernel.mount({ path: '/home/visitor', source: 'memory', writable: true });
  const handle = kernel.grant(pid, 'microphone@1');

  assert.equal(kernel.processes()[0]?.pid, pid);
  assert.equal(kernel.mounts()[0]?.path, '/home/visitor');
  assert.equal(kernel.grants(pid)[0]?.handle, handle);

  kernel.stop(pid, 0);
  assert.equal(kernel.processes().length, 0);
  assert.equal(kernel.grants(pid).length, 0);
});

void test('kernel refuses access for unknown processes', () => {
  const kernel = createKernel();
  assert.throws(() => kernel.grant(99, 'camera@1'), { message: 'PROCESS_NOT_FOUND' });
});
