import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { appPaths } from '../src/main/appPaths.js';
const require = createRequire(import.meta.url);
const { packageVersion, manifest } = require('./msixTestConfig.cjs');

test('MSIX test identity and version are isolated and manifest uses full-trust desktop execution', () => {
  assert.equal(packageVersion('1.2.3'), '1.2.3.0');
  assert.equal(packageVersion('1.2.3.4'), '1.2.3.4');
  for (const invalid of ['1.2', '1.2.3-beta', '1.2.3.65536', '0.0.0.0', '<bad>'])
    assert.throws(() => packageVersion(invalid));
  const xml = manifest('1.2.3.0');
  assert.match(xml, /Name="MusicMolecule.MsixTest"/);
  assert.match(xml, /Publisher="CN=Music Molecule MSIX Test"/);
  assert.match(xml, /EntryPoint="Windows.FullTrustApplication"/);
  assert.match(xml, /runFullTrust/);
  assert.match(xml, /music-molecule-msix-test.exe/);
  assert.doesNotMatch(xml, /com.electron.app|Music Molecule Data/);
});

test('MSIX catalog, settings and playlists cannot reuse the production or unpacked test profile', () => {
  const common = { platform: 'win32', env: { MUSIC_MOLECULE_TEST_DATA_DIR: 'C:\\Users\\listener\\AppData\\Local\\Music Molecule Data' },
    home: 'C:\\Users\\listener', appData: 'C:\\Users\\listener\\AppData\\Roaming', userData: 'C:\\production-profile', resources: 'C:\\app\\resources' };
  const msix = appPaths({ ...common, msixTestProfile: true });
  assert.equal(msix.testProfile, true);
  for (const key of ['db','preferences','playlists','backups','logs','userData']) {
    assert.match(msix[key], /Music Molecule MSIX Test/);
    assert.doesNotMatch(msix[key], /Music Molecule Data|production-profile/);
  }
  assert.notEqual(msix.db, appPaths(common).db);
  assert.notEqual(msix.db, appPaths({ ...common, env: {}, testProfile: true }).db);
});
