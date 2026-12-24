import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createVisualizerSwitch } = require('../src/main/visualizerSwitch.cjs');
const { normalize } = require('../src/shared/visualizerPresentation.cjs');
const state = {
  bounds: { x: -1100, y: 60, width: 900, height: 600 },
  fullscreen: true,
  maximized: false
};
function fixture(extra = {}) {
  const calls = [],
    alive = new Set();
  let maximum = 0,
    cover = false;
  function target(name) {
    let currentState;
    return {
      isOpen: () => alive.has(name),
      async open(presentation) {
        calls.push(name + '.open');
        currentState = presentation || state;
        if (name === 'beatdrop' && extra.fail) throw new Error('Native startup failed');
        alive.add(name);
        maximum = Math.max(maximum, alive.size);
        if (extra.delay) await extra.delay(name);
      },
      async stop() {
        calls.push(name + '.stop');
        await Promise.resolve();
        alive.delete(name);
      },
      async close() {
        await this.stop();
      },
      async presentation() {
        return currentState;
      },
      async capture() {
        calls.push(name + '.capture');
        return {
          presentation: currentState,
          cover: { bounds: state.bounds, png: 'data:image/png;base64,test' }
        };
      }
    };
  }
  const milkdrop = target('milkdrop'),
    beatdrop = target('beatdrop');
  const controller = createVisualizerSwitch({
    milkdrop,
    beatdrop,
    transition: async () => {
      calls.push('cover.show');
      cover = true;
      return () => {
        calls.push('cover.close');
        cover = false;
      };
    }
  });
  return {
    controller,
    milkdrop,
    beatdrop,
    calls,
    alive,
    maximum: () => maximum,
    covered: () => cover
  };
}
test('switching stops the outgoing engine before starting its replacement and transfers geometry', async () => {
  const f = fixture();
  await f.controller.open('milkdrop');
  await f.controller.open('beatdrop');
  assert.deepEqual(await f.beatdrop.presentation(), state);
  assert.equal(f.milkdrop.isOpen(), false);
  assert.equal(f.beatdrop.isOpen(), true);
  assert(
    f.calls.indexOf('milkdrop.stop', f.calls.indexOf('milkdrop.open')) <
      f.calls.indexOf('beatdrop.open')
  );
  await f.controller.open('milkdrop');
  assert.equal(f.beatdrop.isOpen(), false);
  assert.deepEqual(await f.milkdrop.presentation(), state);
  assert.equal(f.maximum(), 1);
  assert.equal(f.covered(), false);
  await f.controller.close();
  assert.equal(f.alive.size, 0);
});
test('same selection focuses without closing its current engine', async () => {
  const f = fixture();
  await f.controller.open('milkdrop');
  f.calls.length = 0;
  await f.controller.open('milkdrop');
  assert.deepEqual(f.calls, ['milkdrop.open']);
  await f.controller.close();
});
test('rapid requests coalesce to the latest selection without overlapping engines', async () => {
  const f = fixture();
  await f.controller.open('milkdrop');
  await Promise.all([
    f.controller.open('beatdrop'),
    f.controller.open('milkdrop'),
    f.controller.open('beatdrop')
  ]);
  assert.equal(f.maximum(), 1);
  assert(f.beatdrop.isOpen());
  assert(!f.milkdrop.isOpen());
  await f.controller.close();
});
test('failed target startup reopens the previous visualizer and dismisses the handoff', async () => {
  const f = fixture({ fail: true });
  await f.controller.open('milkdrop');
  await assert.rejects(f.controller.open('beatdrop'), /Native startup failed/);
  assert(f.milkdrop.isOpen());
  assert.equal(f.covered(), false);
  assert.equal(f.maximum(), 1);
  await f.controller.close();
});
test('quitting during startup leaves no late visualizer running', async () => {
  let release, entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const f = fixture({
    delay: async (name) => {
      if (name === 'beatdrop') {
        entered();
        await new Promise((resolve) => {
          release = resolve;
        });
      }
    }
  });
  await f.controller.open('milkdrop');
  const opening = f.controller.open('beatdrop');
  await started;
  const closing = f.controller.close();
  release();
  await Promise.all([opening, closing]);
  assert.equal(f.alive.size, 0);
  assert.equal(f.covered(), false);
});
test('presentation accepts negative monitor positions and rejects malformed dimensions', () => {
  assert.deepEqual(normalize(state), state);
  for (const bad of [
    { bounds: { ...state.bounds, width: 0 } },
    { bounds: { ...state.bounds, x: Infinity } },
    { bounds: { ...state.bounds, height: 20000 } }
  ])
    assert.equal(normalize(bad), undefined);
});

test('quitting during capture does not create a late transition window', async () => {
  const f = fixture();
  await f.controller.open('milkdrop');
  let release, entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  f.milkdrop.capture = async () => {
    entered();
    await new Promise((resolve) => {
      release = resolve;
    });
    return {
      presentation: state,
      cover: { bounds: state.bounds, png: 'data:image/png;base64,test' }
    };
  };
  const switching = f.controller.open('beatdrop');
  await started;
  const closing = f.controller.close();
  release();
  await Promise.all([switching, closing]);
  assert(!f.calls.includes('cover.show'));
  assert.equal(f.alive.size, 0);
});

test('the player toggle closes Butterchurn and a later toggle reopens it without disposing the coordinator', async () => {
  const { controller: switcher, alive } = fixture();
  await switcher.toggle('milkdrop');
  assert(alive.has('milkdrop'));
  await switcher.toggle('milkdrop');
  assert(!alive.has('milkdrop'));
  await switcher.toggle('milkdrop');
  assert(alive.has('milkdrop'));
  await switcher.close();
});
