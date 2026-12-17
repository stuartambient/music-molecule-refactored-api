import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  visualizerWaveform,
  analyserWindowSize
} from '../src/renderer/src/utility/visualizerWaveform.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { milkdropPresets } from '../src/renderer/src/utility/milkdropPresets.mjs';

test('real waveform snapshots preserve tone frequency at standard and high output rates', () => {
  for (const rate of [44100, 48000, 96000, 192000, 384000]) {
    const samples = Float32Array.from(
      { length: analyserWindowSize(rate) },
      (_, index) => 0.5 * Math.sin((2 * Math.PI * 440 * index) / rate)
    );
    const snapshot = visualizerWaveform(samples, rate);
    assert(snapshot instanceof Uint8Array);
    assert.equal(snapshot.length, 1024);
    let rising = 0;
    for (let index = 1; index < snapshot.length; index++)
      if (snapshot[index - 1] < 128 && snapshot[index] >= 128) rising++;
    assert(rising >= 9 && rising <= 11, `440 Hz changed at ${rate} Hz output`);
    assert(Math.max(...snapshot) > 180 && Math.min(...snapshot) < 76);
  }
});
test('waveform silence is centered and oversized samples are clipped', () => {
  const silence = visualizerWaveform(new Float32Array(2048), 44100);
  assert(silence.every((value) => value === 128));
  assert(visualizerWaveform(new Float32Array(2048).fill(4), 44100).every((value) => value === 255));
  assert(visualizerWaveform(new Float32Array(2048).fill(-4), 44100).every((value) => value === 0));
});
test('only bounded real-audio byte snapshots can cross visualizer IPC', () => {
  const frame = {
    title: 'Test',
    artist: 'Test',
    source: 'builtin',
    playing: true,
    available: true,
    level: 0.2,
    peak: 0.5
  };
  validateIpcArguments('visualizer-frame', [{ ...frame, waveform: Array(1024).fill(128) }]);
  for (const waveform of [
    new Uint8Array(1023),
    new Uint8Array(2048),
    new Float32Array(1024),
    Array(1024).fill(-1),
    Array(1024).fill(256),
    Array(1024).fill(0.5),
    Array(1024).fill(NaN),
    'samples'
  ])
    assert.throws(() => validateIpcArguments('visualizer-frame', [{ ...frame, waveform }]));
  assert.throws(() =>
    validateIpcArguments('visualizer-frame', [
      { ...frame, source: 'mpv', waveform: Array(1024).fill(128) }
    ])
  );
});
test('bundled Butterchurn presets have author credits and static precompiled functions', () => {
  assert.equal(milkdropPresets.length, 79);
  const selection = JSON.parse(
    readFileSync(new URL('./butterchurnPresets.json', import.meta.url), 'utf8')
  );
  assert.deepEqual(
    milkdropPresets.map((p) => p.name),
    selection.presets
  );
  assert(!milkdropPresets.some((p) => /confetti|cloud journey|halcyon dreams 3/i.test(p.name)));
  assert.equal(selection.frequencyPresets.length, 8);
  for (const name of selection.frequencyPresets) assert(selection.presets.includes(name));
  assert(selection.frequencyPresets.includes('drasla - simplespectrogram 3'));
  assert.equal(new Set(milkdropPresets.map((p) => p.name)).size, 79);
  for (const preset of milkdropPresets) {
    assert(preset.name.length > 0);
    assert.match(preset.sourceSha256, /^[a-f0-9]{64}$/);
    const data = preset.create();
    assert.equal(typeof data.init_eqs, 'function');
    assert.equal(typeof data.frame_eqs, 'function');
    for (const item of [data, ...data.waves, ...data.shapes])
      for (const key of Object.keys(item)) assert(!key.endsWith('_eqs_str'));
    assert.notEqual(data, preset.create());
  }
});
