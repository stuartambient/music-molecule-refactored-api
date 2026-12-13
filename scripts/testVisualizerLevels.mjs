import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createMpvVisualization } from '../src/main/mpvVisualization.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';

function fixture(command) {
  const client = { socket: {}, child: {}, command };
  let pending = Promise.resolve();
  return {
    client,
    enqueue(operation) {
      const result = pending.then(operation);
      pending = result.catch(() => {});
      return result;
    },
    idle: () => pending
  };
}
test('visualizer uses a labeled pass-through filter only while requested and removes only its own filter', async () => {
  const calls = [],
    levels = [];
  const service = fixture(async (command) => {
    calls.push(command);
    return {
      'lavfi.astats.Overall.RMS_level': '-6.020599913',
      'lavfi.astats.Overall.Peak_level': '-Infinity'
    };
  });
  const analyzer = createMpvVisualization(service, (value) => levels.push(value));
  assert.equal(calls.length, 0);
  analyzer.setEnabled(true);
  await service.idle();
  assert(Math.abs(levels[0].level - 0.5) < 0.0001);
  assert.equal(levels[0].peak, 0);
  analyzer.setEnabled(false);
  await service.idle();
  const count = calls.length;
  await wait(150);
  assert.equal(calls.length, count);
  assert.deepEqual(calls.at(-1), ['af', 'remove', '@mmvisualizer']);
  assert(
    !calls.some((command) => ['loadfile', 'stop', 'seek', 'playlist-clear'].includes(command[0]))
  );
});
test('closing during a pending metadata response suppresses late samples; missing mpv is not started', async () => {
  let finish;
  const levels = [];
  const service = fixture(async (command) =>
    command[0] === 'get_property'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : null
  );
  const analyzer = createMpvVisualization(service, (value) => levels.push(value));
  analyzer.setEnabled(true);
  await wait(10);
  analyzer.setEnabled(false);
  finish({ 'lavfi.astats.Overall.RMS_level': '0' });
  await service.idle();
  assert.equal(levels.length, 0);
  service.client.socket = null;
  analyzer.setEnabled(true);
  await service.idle();
  analyzer.setEnabled(false);
  await service.idle();
  assert.equal(levels.length, 0);
});
test('failed analysis reports unavailable without changing playback', async () => {
  const levels = [];
  const service = fixture(async () => {
    throw new Error('Filter unavailable');
  });
  const analyzer = createMpvVisualization(service, (value) => levels.push(value));
  analyzer.setEnabled(true);
  await service.idle();
  await wait(5);
  analyzer.setEnabled(false);
  await service.idle();
  assert.deepEqual(levels, [{ level: 0, peak: 0, available: false }]);
});
test('visualizer has no catalog, file, playback or generic IPC privileges', () => {
  assert(canRequest('main', 'send', 'visualizer-frame'));
  assert(canRequest('visualizer', 'invoke', 'get-visualizer-state'));
  for (const channel of ['mpv-load', 'update-tags', 'get-tracks', 'get-cover'])
    assert(!canRequest('visualizer', 'invoke', channel));
  assert(!canRequest('visualizer', 'send', 'visualizer-frame'));
  validateIpcArguments('visualizer-frame', [
    {
      title: 'Song',
      artist: 'Artist',
      playing: true,
      source: 'mpv',
      level: 0.2,
      peak: 0.5,
      available: true
    }
  ]);
  for (const level of [NaN, Infinity, -1, 2])
    assert.throws(() =>
      validateIpcArguments('visualizer-frame', [
        {
          title: 'Song',
          artist: 'Artist',
          playing: true,
          source: 'mpv',
          level,
          peak: 0,
          available: true
        }
      ])
    );
  assert.throws(() => validateIpcArguments('visualizer-action', ['arbitrary-command']));
});
