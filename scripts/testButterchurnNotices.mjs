import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  generateButterchurnNotices,
  verifyButterchurnNotices
} = require('./buildButterchurnNotices.cjs');
const { load } = require('js-yaml');
test('distribution notices preserve all selected credits, full licenses and the math-package evidence gap', async () => {
  const folder = await generateButterchurnNotices();
  const note = fs.readFileSync(path.join(folder, 'NOTICE.txt'), 'utf8');
  const selected = require('./butterchurnPresets.json');
  for (const name of selected.presets) assert(note.includes(name), name);
  assert(!/Confetti|cloud journey/.test(note));
  assert(note.includes('Copyright (c) 2013-2018 Jordan Berg'));
  assert(note.includes('Copyright (c) 2014-present Sebastian McKenzie and other contributors'));
  assert(note.includes('Rick Waldron'));
  assert(note.includes('no standalone LICENSE or copyright notice'));
  assert.equal((note.match(/Permission is hereby granted/g) || []).length, 4);
  assert.equal((note.match(/THE SOFTWARE IS PROVIDED/g) || []).length, 4);
  assert(!folder.includes('dist'));
});
test('packaged resource verification detects a missing notice or stale preset credits', async () => {
  const source = await generateButterchurnNotices();
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-visualizer-notices-'));
  try {
    const target = path.join(fixture, 'licenses/butterchurn');
    fs.cpSync(source, target, { recursive: true });
    assert.equal(verifyButterchurnNotices(fixture).presetCount, 34);
    const license = path.join(target, 'LICENSE.butterchurn.txt');
    const original = fs.readFileSync(license);
    fs.writeFileSync(license, 'truncated notice');
    assert.throws(() => verifyButterchurnNotices(fixture), /Missing or changed/);
    fs.writeFileSync(license, original);
    const manifestFile = path.join(target, 'components.json');
    const manifest = JSON.parse(fs.readFileSync(manifestFile));
    manifest.presets.pop();
    fs.writeFileSync(manifestFile, JSON.stringify(manifest));
    assert.throws(() => verifyButterchurnNotices(fixture), /stale/);
  } finally {
    assert.equal(path.dirname(fixture), path.resolve(os.tmpdir()));
    assert(path.basename(fixture).startsWith('mm-visualizer-notices-'));
    fs.rmSync(fixture, { recursive: true, force: true });
  }
});
test('production and separate test/MSIX packages all generate and include the Butterchurn notices', () => {
  const base = load(fs.readFileSync('electron-builder.yml', 'utf8'));
  const configs = [
    base,
    require('../electron-builder.test.cjs'),
    require('../electron-builder.msix-test.cjs'),
    require('../electron-builder.beatdrop-test.cjs')
  ];
  for (const config of configs) {
    assert.equal(config.beforePack, './scripts/buildButterchurnNotices.cjs');
    assert(
      config.extraResources.some(
        (r) => r.from === './build/licenses/butterchurn' && r.to === './licenses/butterchurn'
      )
    );
  }
});
