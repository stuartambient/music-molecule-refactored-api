import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { appPaths } from '../src/main/appPaths.js';
const require = createRequire(import.meta.url);
const store = require('./msixStoreConfig.cjs');
const trial = require('./msixTestConfig.cjs');
test('Store manifest uses assigned identity and distinct Explorer classes, leaving trial identity unchanged', () => {
  const xml = store.manifest('1.0.0.0');
  assert.match(xml, /Name="StuartAmbient\.MusicMolecule"/);
  assert.match(xml, /Publisher="CN=DC081C1D-E145-4F3C-B3C0-00A659DAFD40"/);
  assert.match(xml, /<PublisherDisplayName>StuartAmbient<\/PublisherDisplayName>/);
  assert.match(xml, /Executable="music-molecule.exe"/);
  assert.match(xml, /EntryPoint="Windows.FullTrustApplication"/);
  assert.match(xml, /B4EDC5A8-/);
  assert.match(xml, /B4EDC5A9-/);
  assert.doesNotMatch(xml, /MsixTest|MSIX Test|msix-test|A4EDC5A[89]-/);
  assert.match(trial.manifest('1.0.35.0'), /Name="MusicMolecule.MsixTest"/);
  assert.match(trial.manifest('1.0.35.0'), /A4EDC5A8-/);
});
test('Store catalog and settings remain separate from production and trial, with no test label', () => {
  const common = {
    platform: 'win32',
    env: { MUSIC_MOLECULE_TEST_DATA_DIR: 'C:\\live' },
    home: 'C:\\Users\\listener',
    appData: 'C:\\Users\\listener\\AppData\\Roaming',
    userData: 'C:\\production-profile',
    resources: 'C:\\app\\resources'
  };
  const result = appPaths({ ...common, storeProfile: true });
  assert.equal(result.testProfile, false);
  assert.equal(result.storeProfile, true);
  for (const key of ['db', 'preferences', 'playlists', 'backups', 'logs', 'userData']) {
    assert.match(result[key], /Music Molecule Store/);
    assert.notEqual(result[key], appPaths(common)[key]);
    assert.notEqual(result[key], appPaths({ ...common, msixTestProfile: true })[key]);
  }
});
