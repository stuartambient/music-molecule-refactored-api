import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { transformSync } = require('esbuild');
const { visualizerMenu } = require('../src/main/beatdropPreviewLauncher.cjs');
const source = fs.readFileSync(new URL('../src/shared/visualizerFeatures.js', import.meta.url), 'utf8');
function availability(value) {
  const module = { exports: {} };
  const define = value === undefined ? {} : { __MUSIC_MOLECULE_BEATDROP_ENABLED__: String(value) };
  const { code } = transformSync(source, { format: 'cjs', define });
  vm.runInNewContext(code, { module, exports: module.exports });
  return module.exports.beatdropAvailable;
}
test('MSIX feature flag removes native launch/install choices while Butterchurn remains usable', async () => {
  let opened = 0;
  assert.equal(availability(false), false);
  const menu = visualizerMenu({
    showBeatdrop: availability(false),
    visualizer: { open: async () => opened++ },
    beatdrop: { open: assert.fail },
    installBeatdrop: assert.fail,
    showError: assert.fail
  });
  assert.deepEqual(menu.submenu.map(item => item.label), ['Butterchurn…']);
  menu.submenu[0].click();
  await Promise.resolve();
  assert.equal(opened, 1);
});
test('dev/private builds keep native visualizer and installer available', () => {
  assert.equal(availability(), true);
  assert.equal(availability(true), true);
  const labels = visualizerMenu({ showBeatdrop: availability() }).submenu.map(item => item.label);
  assert(labels.includes('BeatDrop…'));
  assert(labels.includes('Install BeatDrop pack…'));
});
test('MSIX packaging excludes BeatDrop helper resources and still includes mpv', () => {
  const config = require('../electron-builder.msix-test.cjs');
  assert(!config.extraResources.some(item => item.to.includes('beatdrop-preview')));
  assert(config.win.extraResources.some(item => item.to === './mpv'));
});
