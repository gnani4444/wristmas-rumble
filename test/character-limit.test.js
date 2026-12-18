import assert from 'node:assert/strict';
import childProcess, { spawn } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import test from 'node:test';
import { design, direct } from '../director.js';
import { portrait } from '../portrait.js';

test('failed launches count in separate rolling windows for sprites and portraits', async t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const launches = t.mock.method(childProcess, 'spawn', () => {
    throw new Error('Simulate an unavailable CLI');
  });
  syncBuiltinESMExports();
  t.after(() => {
    launches.mock.restore();
    syncBuiltinESMExports();
  });
  assert.equal(spawn, launches);

  const sprite = () => design({description:'bear', player:1});
  const image = () => portrait({pixels:Array(16).fill('1'.repeat(16))});
  await design();
  await portrait();
  assert.equal(launches.mock.callCount(), 0);

  await sprite();
  now = 1000;
  await Promise.all(Array.from({length:15}, sprite));
  assert.equal(launches.mock.callCount(), 12);
  await Promise.all(Array.from({length:15}, image));
  assert.equal(launches.mock.callCount(), 24);
  await direct();
  assert.equal(launches.mock.callCount(), 25);

  now = 59_999;
  assert.equal((await sprite()).live, false);
  assert.equal(await image(), null);
  assert.equal(launches.mock.callCount(), 25);
  now = 60_000;
  await Promise.all([sprite(), sprite(), image()]);
  assert.equal(launches.mock.callCount(), 26);
  now = 61_000;
  await image();
  assert.equal(launches.mock.callCount(), 27);
});
