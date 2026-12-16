import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
const { verify } = createRequire(import.meta.url)('./curatedBeatdropPresets.cjs');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-curated-preset-'));
  t.after(() => {
    assert.equal(path.dirname(path.resolve(root)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith('mm-curated-preset-'));
    fs.rmSync(root, { recursive: true, force: true });
  });
  const entries = ['Approved Clock', 'Approved Milksplat'].map((name) => {
    const data = Buffer.from('reviewed source ' + name);
    const file = 'presets/' + name + '.milk';
    const target = path.join(root, 'BeatDrop Resources', file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    return { path: file, sha256: createHash('sha256').update(data).digest('hex') };
  });
  for (const name of [
    'PRESET-CREDITS.txt',
    'licenses/Milksplat-MIT.txt',
    'licenses/BeatDrop-BSD3.txt',
    'licenses/maintainer-grants.json'
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), 'fixture notice');
  }
  return { root, entries, target: (value) => path.join(root, 'BeatDrop Resources', value) };
}
test('only exact reviewed bytes pass the curated staging check', (t) => {
  const f = fixture(t);
  assert.equal(verify(f.root, f.entries).length, 2);
  fs.writeFileSync(f.target(f.entries[0].path), 'changed bytes');
  assert.throws(() => verify(f.root, f.entries), /changed preset/);
});
test('replacing an approved path with an unreviewed preset is rejected even at the same count', (t) => {
  const f = fixture(t);
  fs.unlinkSync(f.target(f.entries[0].path));
  fs.writeFileSync(f.target('presets/Unreviewed.milk'), 'third-party preset');
  assert.throws(() => verify(f.root, f.entries), /Unexpected/);
});
test('unreviewed textures and extra startup presets cannot enter the curated pack', (t) => {
  const f = fixture(t);
  fs.mkdirSync(f.target('textures'), { recursive: true });
  fs.writeFileSync(f.target('textures/uncleared.png'), 'image');
  assert.throws(() => verify(f.root, f.entries), /texture pool/);
  fs.unlinkSync(f.target('textures/uncleared.png'));
  fs.mkdirSync(f.target('startuppreset'), { recursive: true });
  fs.writeFileSync(f.target('startuppreset/other.milk'), 'unreviewed fallback');
  assert.throws(() => verify(f.root, f.entries), /additional preset/);
});
test('required attribution and full license files must be present', (t) => {
  const f = fixture(t);
  fs.unlinkSync(path.join(f.root, 'licenses/Milksplat-MIT.txt'));
  assert.throws(() => verify(f.root, f.entries), /Missing preset notice/);
});
