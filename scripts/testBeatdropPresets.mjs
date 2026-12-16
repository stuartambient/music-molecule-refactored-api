import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
const require = createRequire(import.meta.url);
const { scanPresets, createPresetController } = require('./beatdropPreview/presets.cjs');
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'mm-preset-test-'));
  t.after(async () => {
    assert.equal(path.dirname(root), tmpdir());
    await rm(root, { recursive: true, force: true });
  });
  const source = path.join(root, 'source');
  await mkdir(path.join(source, 'Group'), { recursive: true });
  await writeFile(path.join(source, 'A.milk'), 'RED');
  await writeFile(path.join(source, 'Group', 'B.MILK'), 'BLUE');
  await writeFile(path.join(source, 'ignored.txt'), 'not a preset');
  const catalog = await scanPresets(source);
  let clock = 0,
    tick;
  const commands = [];
  const controller = await createPresetController({
    catalog,
    directory: path.join(root, 'session'),
    command: (value) => commands.push(value),
    now: () => clock,
    choose: () => 0,
    timers: {
      setInterval: (callback) => {
        tick = callback;
        return 1;
      },
      clearInterval: () => {}
    }
  });
  t.after(() => controller.close());
  return {
    controller,
    catalog,
    commands,
    advance: async (ms) => {
      clock += ms;
      tick();
      await new Promise((resolve) => setImmediate(resolve));
      await new Promise((resolve) => setImmediate(resolve));
    }
  };
}
test('catalog is searchable presentation data; selection uses session copies and leaves originals unchanged', async (t) => {
  const f = await fixture(t);
  assert.equal(f.catalog.length, 2);
  assert.equal(f.controller.state().auto, false);
  assert.equal(f.controller.catalog()[0].file, undefined);
  f.controller.ready();
  assert.deepEqual(f.commands, ['O', 'P']);
  await f.controller.select(f.catalog[1].id);
  assert.equal(await readFile(f.controller.slots[0], 'utf8'), 'BLUE');
  assert.equal(await readFile(f.controller.slots[1], 'utf8'), 'BLUE');
  assert.equal(await readFile(f.catalog[0].file, 'utf8'), 'RED');
  assert.equal(await readFile(f.catalog[1].file, 'utf8'), 'BLUE');
  assert.equal(f.controller.state().selectedId, f.catalog[1].id);
  await assert.rejects(f.controller.select('../../outside.milk'));
});
test('automatic cycle clock follows playback, respects off, and resets on interval changes', async (t) => {
  const f = await fixture(t);
  f.controller.ready();
  f.controller.setPlaying(true);
  f.controller.settings({ auto: true, seconds: 5 });
  await f.advance(2000);
  f.controller.setPlaying(false);
  await f.advance(20000);
  assert.equal(f.commands.length, 2);
  f.controller.setPlaying(true);
  await f.advance(3100);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(f.controller.state().selectedId, f.catalog[1].id);
  f.controller.settings({ auto: false, seconds: 5 });
  await f.advance(60000);
  assert.equal(f.controller.state().selectedId, f.catalog[1].id);
  assert.throws(() => f.controller.settings({ auto: true, seconds: 0 }));
  assert.throws(() => f.controller.settings({ auto: true, seconds: NaN }));
});

test('minimize suspends the cycle clock and restart resets native slots without losing settings', async (t) => {
  const f = await fixture(t);
  f.controller.ready();
  f.controller.setPlaying(true);
  f.controller.settings({ auto: true, seconds: 5 });
  await f.advance(2000);
  f.controller.setActive(false);
  await f.advance(60000);
  assert.equal(f.commands.length, 2);
  f.controller.setActive(true);
  await f.advance(3100);
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(f.controller.state().selectedId, f.catalog[1].id);
  await f.controller.reset();
  assert.equal(f.controller.state().ready, false);
  assert.equal(f.controller.state().auto, true);
  assert.equal(f.controller.state().seconds, 5);
  assert.equal(await readFile(f.controller.slots[0], 'utf8'), 'RED');
  assert.equal(await readFile(f.controller.slots[1], 'utf8'), 'RED');
  f.controller.ready();
  assert.deepEqual(f.commands.slice(-2), ['O', 'P']);
});
