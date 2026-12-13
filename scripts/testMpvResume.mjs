import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { MpvService } from '../src/main/mpvService.js';

function fixture() {
  let clock = 0,
    pending;
  const commands = [],
    events = [];
  const native = { 'time-pos': 42, pause: false, 'paused-for-cache': false, seeking: false };
  const client = new EventEmitter();
  client.command = async (command) => {
    commands.push(command);
    if (command[0] === 'get_property') return native[command[1]];
  };
  const service = new MpvService({
    client,
    now: () => clock,
    resumeTimers: {
      setTimeout: (callback) => {
        pending = callback;
        return callback;
      },
      clearTimeout: (handle) => {
        if (pending === handle) pending = null;
      }
    }
  });
  service.session = { sessionId: 's' };
  service.state = { entryKey: 's:1', position: 42, duration: 200, ready: true };
  service.on('state', (event) => events.push(event));
  return {
    service,
    commands,
    events,
    native,
    async pause(duration = 1800000) {
      await service.control('s', 'pause', true);
      clock += duration;
      await service.control('s', 'pause', false);
    },
    async tick() {
      const callback = pending;
      pending = null;
      callback?.();
      await setImmediate();
      await service.mutations;
      await setImmediate();
    },
    pending: () => Boolean(pending)
  };
}

test('short pauses do not schedule recovery; a long resume that advances needs no reset', async () => {
  const f = fixture();
  await f.pause(1000);
  assert.equal(f.pending(), false);
  await f.pause();
  assert(f.pending());
  f.native['time-pos'] = 43;
  await f.tick();
  assert.equal(
    f.commands.some((c) => c[0] === 'ao-reload'),
    false
  );
});

test('a stalled long resume recovers once at its held position, preserving queue and output', async () => {
  const f = fixture();
  const queue = [{ track_id: 'a' }, { track_id: 'b' }];
  f.service.session.queue = queue;
  f.service.outputDevice = 'selected-device';
  await f.pause();
  await f.tick();
  assert.deepEqual(f.commands.filter((c) => c[0] !== 'get_property').slice(-3), [
    ['ao-reload'],
    ['seek', 42, 'absolute+exact'],
    ['set_property', 'pause', false]
  ]);
  assert.equal(f.service.session.queue, queue);
  assert.equal(f.service.outputDevice, 'selected-device');
  await f.tick();
  assert.equal(f.commands.filter((c) => c[0] === 'ao-reload').length, 1);
  assert.match(f.events.at(-1).error.message, /could not resume/);
  assert.equal(f.pending(), false);
});

test('successful recovery does not report an error', async () => {
  const f = fixture();
  await f.pause();
  await f.tick();
  f.native['time-pos'] = 43;
  await f.tick();
  assert.equal(
    f.events.some((event) => event.type === 'error'),
    false
  );
});

for (const [property, value] of [
  ['pause', true],
  ['seeking', true],
  ['paused-for-cache', true],
  ['time-pos', null]
]) {
  test(`resume does not reset playback while ${property}=${value}`, async () => {
    const f = fixture();
    await f.pause();
    f.native[property] = value;
    await f.tick();
    assert.equal(
      f.commands.some((c) => c[0] === 'ao-reload'),
      false
    );
  });
}

for (const action of ['pause', 'seek', 'track', 'ended']) {
  test(`a newer ${action} cancels long-pause recovery`, async () => {
    const f = fixture();
    await f.pause();
    if (action === 'pause') await f.service.control('s', 'pause', true);
    if (action === 'seek') await f.service.control('s', 'seek', 90);
    if (action === 'track') f.service.state.entryKey = 's:2';
    if (action === 'ended') f.service.state.ended = true;
    await f.tick();
    assert.equal(
      f.commands.some((c) => c[0] === 'ao-reload'),
      false
    );
  });
}

test('a pause requested during output recovery prevents its seek and unpause', async () => {
  const f = fixture();
  const original = f.service.client.command;
  let newer;
  f.service.client.command = async (command) => {
    const result = await original(command);
    if (command[0] === 'ao-reload') newer = f.service.control('s', 'pause', true);
    return result;
  };
  await f.pause();
  await f.tick();
  await newer;
  assert.equal(
    f.commands.some((c) => c[0] === 'seek'),
    false
  );
  assert.deepEqual(f.commands.at(-1), ['set_property', 'pause', true]);
});

test('near EOF does not schedule a recovery', async () => {
  const f = fixture();
  f.service.state.position = 199.99;
  f.native['time-pos'] = 199.99;
  await f.pause();
  assert.equal(f.pending(), false);
});

test('a stale renderer position cannot disguise a native stall as progress', async () => {
  const f = fixture();
  f.service.state.position = 41.8;
  await f.pause();
  await f.tick();
  assert(f.commands.some((command) => command[0] === 'ao-reload'));
  assert.deepEqual(
    f.commands.find((command) => command[0] === 'seek'),
    ['seek', 42, 'absolute+exact']
  );
});
