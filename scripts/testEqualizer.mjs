import test from 'node:test';
import assert from 'node:assert/strict';
import {
  flatEqualizer,
  equalizerPreferences,
  validEqualizerCommand
} from '../src/shared/equalizer.js';
import { createMpvEqualizer } from '../src/main/mpvEqualizer.js';
import { createEqualizerStore } from '../src/main/equalizerStore.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
test('EQ defaults to bypass, clamps malformed saved settings and rejects unsafe control payloads', () => {
  assert.equal(equalizerPreferences().enabled, false);
  assert.deepEqual(
    equalizerPreferences({ bands: [999, NaN], preamp: -100 }).bands,
    [12, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  );
  for (const command of [
    { type: 'set', settings: { ...flatEqualizer(), bands: [0] } },
    { type: 'save', name: '\0bad' },
    { type: 'set', settings: { ...flatEqualizer(), filter: 'lavfi=movie=bad' } },
    { type: 'save', name: ' '.repeat(5) }
  ])
    assert.equal(validEqualizerCommand(command), false);
  assert.doesNotThrow(() =>
    validateIpcArguments(
      'update-equalizer',
      [{ type: 'set', settings: flatEqualizer() }],
      'equalizer'
    )
  );
  assert.equal(canRequest('equalizer', 'invoke', 'mpv-load'), false);
  assert.equal(canRequest('equalizer', 'invoke', 'save-preferences'), false);
  assert.equal(canRequest('equalizer', 'invoke', 'update-equalizer'), true);
  assert.equal(canRequest('main', 'invoke', 'get-equalizer'), true);
  assert.equal(canRequest('main', 'invoke', 'set-attached-equalizer'), true);
  assert.equal(canRequest('equalizer', 'invoke', 'set-attached-equalizer'), false);
  assert.equal(canRequest('main', 'invoke', 'close-attached-equalizer'), false);
  assert.throws(() =>
    validateIpcArguments(
      'set-attached-equalizer',
      [{ visible: true, left: 0, top: 500, width: 90000 }],
      'main'
    )
  );
  assert.throws(() =>
    validateIpcArguments(
      'set-attached-equalizer',
      [{ visible: true, left: -1, top: 500, width: 300 }],
      'main'
    )
  );
  assert.doesNotThrow(() =>
    validateIpcArguments(
      'set-attached-equalizer',
      [{ visible: true, left: 0, top: 500, width: 300 }],
      'main'
    )
  );
  assert.equal(canRequest('main', 'invoke', 'update-equalizer'), true);
  assert.equal(canRequest('main', 'events', 'equalizer-state'), true);
});
test('EQ updates in place and removes only its own filter; settings survive mpv process changes', async () => {
  const commands = [];
  const client = { child: { pid: 1 }, socket: true, command: async (args) => commands.push(args) };
  const equalizer = createMpvEqualizer(client);
  await equalizer.set(flatEqualizer());
  assert.equal(commands.length, 0);
  await equalizer.set({ ...flatEqualizer(), enabled: true });
  assert.equal(commands[0][0], 'af');
  assert.match(commands[0][2], /^@mmequalizer:lavfi=/);
  commands.length = 0;
  await equalizer.set({
    ...flatEqualizer(),
    enabled: true,
    preamp: -4,
    bands: [0, 0, 0, 0, 4, 0, 0, 0, 0, 0]
  });
  assert.deepEqual(
    commands.map((command) => command[0]),
    ['af-command', 'af-command']
  );
  assert.equal(commands[1][4], 'equalizer@mmband4');
  commands.length = 0;
  await equalizer.apply();
  assert.equal(commands.length, 0);
  client.child = { pid: 2 };
  await equalizer.apply();
  assert.equal(commands[0][1], 'add');
  commands.length = 0;
  await equalizer.set(flatEqualizer());
  assert.deepEqual(commands, [['af', 'remove', '@mmequalizer']]);
});
test('EQ failures restore the prior curve without clearing unrelated filters', async () => {
  const commands = [];
  let fail = false;
  const client = {
    child: {},
    socket: true,
    command: async (args) => {
      commands.push(args);
      if (fail && args[0] === 'af-command') {
        fail = false;
        throw Error('unsupported');
      }
    }
  };
  const equalizer = createMpvEqualizer(client);
  await equalizer.set({ ...flatEqualizer(), enabled: true });
  fail = true;
  await assert.rejects(
    equalizer.set({ ...flatEqualizer(), enabled: true, preamp: -3 }),
    /unsupported/
  );
  assert.ok(
    commands.some((args) => args[0] === 'af' && args[1] === 'remove' && args[2] === '@mmequalizer')
  );
  assert.ok(!commands.some((args) => args[0] === 'af' && args[1] === 'set'));
});
test('Named presets persist, replace explicitly, recall and delete without changing bypass state', async () => {
  let preferences = { mainTheme: 'theme-2', equalizer: { ...flatEqualizer(), enabled: true } };
  const store = createEqualizerStore({
    getPreferences: async () => preferences,
    savePreferences: async (patch) => {
      preferences = { ...preferences, ...patch };
      return true;
    },
    apply: async () => {}
  });
  await store.update({
    type: 'set',
    settings: {
      ...flatEqualizer(),
      enabled: true,
      preamp: -5,
      bands: [5, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    }
  });
  await store.update({ type: 'save', name: '  My headphones  ' });
  await store.update({ type: 'reset' });
  const recalled = await store.update({ type: 'load', name: 'My headphones' });
  assert.equal(recalled.preamp, -5);
  assert.equal(recalled.bands[0], 5);
  assert.equal(recalled.enabled, true);
  await store.update({ type: 'save', name: 'MY HEADPHONES' });
  assert.equal((await store.read()).presets.length, 1);
  const reopened = createEqualizerStore({
    getPreferences: async () => preferences,
    savePreferences: async () => true,
    apply: async () => {}
  });
  assert.equal((await reopened.read()).presets[0].name, 'MY HEADPHONES');
  await store.update({ type: 'delete', name: 'MY HEADPHONES' });
  assert.equal((await store.read()).presets.length, 0);
  assert.equal((await store.read()).bands[0], 5);
  assert.equal(preferences.mainTheme, 'theme-2');
});
test('A preference-write failure rolls back the live curve; later updates still work', async () => {
  let fail = true;
  const applied = [];
  const store = createEqualizerStore({
    getPreferences: async () => ({}),
    savePreferences: async () => !fail,
    apply: async (value) => applied.push(value.preamp)
  });
  await assert.rejects(
    store.update({ type: 'set', settings: { ...flatEqualizer(), preamp: -6 } }),
    /could not be saved/
  );
  assert.equal(applied.at(-1), 0);
  assert.equal((await store.read()).preamp, 0);
  fail = false;
  await store.update({ type: 'set', settings: { ...flatEqualizer(), preamp: -2 } });
  assert.equal((await store.read()).preamp, -2);
});
