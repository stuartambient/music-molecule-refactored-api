import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
const calls = [],
  listeners = new Map();
let losses = 0;
globalThis.__milkdropFixture = {
  createVisualizer: (context, canvas, options) => {
    assert.equal(context, null);
    assert.equal(options.pixelRatio, 1);
    return {
      loadPreset: (preset, blend) => calls.push({ preset, blend }),
      setRendererSize: () => {},
      render: (options) => calls.push({ audio: Array.from(options.audioLevels.timeByteArray) })
    };
  }
};
const hooks = registerHooks({
  resolve(name, context, next) {
    return name === 'butterchurn'
      ? {
          url: 'data:text/javascript,export default globalThis.__milkdropFixture',
          shortCircuit: true
        }
      : next(name, context);
  }
});
const { createMilkdrop, milkdropPresetNames } = await import('../src/renderer/src/utility/visualizerMilkdrop.js');
hooks.deregister();
const canvas = {
  getContext: () => ({ getExtension: () => ({ loseContext: () => losses++ }) }),
  addEventListener: (name, callback) => listeners.set(name, callback),
  removeEventListener: (name) => listeners.delete(name)
};
const frame = {
  source: 'builtin',
  playing: true,
  available: true,
  waveform: Array(1024).fill(160)
};
test('Butterchurn receives actual snapshots without an audio context and freezes when paused or waiting for a waveform', () => {
  const selected = [];
  const visualizer = createMilkdrop(
    canvas,
    () => {},
    (index) => selected.push(index)
  );
  visualizer.render(frame, 2, 0.1, false);
  assert(calls.at(-1).audio.every((value) => value === 192));
  const count = calls.length;
  visualizer.render({ ...frame, playing: false }, 1, 50, true);
  visualizer.render({ ...frame, source: 'mpv', waveform: undefined }, 1, 50, true);
  assert.equal(calls.length, count);
  for (let i = 0; i < 46; i++) visualizer.render(frame, 1, 1, true);
  assert.deepEqual(selected, [2, 3]);
  visualizer.preset(2, 0);
  assert.equal(calls.at(-1).blend, 0);
  visualizer.render({ ...frame, playing: false }, 1, 0.1, false);
  assert(calls.at(-1).audio.every((value) => value === 128));
  visualizer.dispose();
  assert.equal(losses, 1);
  assert.equal(listeners.size, 0);
  const end = calls.length;
  visualizer.render(frame, 1, 0.1, true);
  visualizer.preset(0);
  visualizer.dispose();
  assert.equal(calls.length, end);
  assert.equal(losses, 1);
});


test('Butterchurn restores a saved preset by name and safely falls back if it was removed', () => {
  for (const [name, expected] of [[milkdropPresetNames[17], 17], ['Removed preset', 2], [undefined, 2]]) {
    const selected = [];
    const visualizer = createMilkdrop(canvas, () => {}, index => selected.push(index), name);
    assert.deepEqual(selected, [expected]);
    assert.equal(calls.at(-1).blend, 0);
    visualizer.dispose();
  }
});
