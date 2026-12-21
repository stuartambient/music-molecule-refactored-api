/* global __MUSIC_MOLECULE_STORE_BUILD__, __MUSIC_MOLECULE_TEST_BUILD__, __MUSIC_MOLECULE_MSIX_TEST_BUILD__, __MUSIC_MOLECULE_BEATDROP_TEST_BUILD__ */
import { app } from 'electron';
import os from 'node:os';
import fs from 'node:fs';
import process from 'node:process';
import { appPaths } from './appPaths.js';

const storeProfile =
  typeof __MUSIC_MOLECULE_STORE_BUILD__ !== 'undefined' && __MUSIC_MOLECULE_STORE_BUILD__ === true;
const beatdropTestProfile =
  typeof __MUSIC_MOLECULE_BEATDROP_TEST_BUILD__ !== 'undefined' &&
  __MUSIC_MOLECULE_BEATDROP_TEST_BUILD__ === true;
const msixTestProfile =
  typeof __MUSIC_MOLECULE_MSIX_TEST_BUILD__ !== 'undefined' &&
  __MUSIC_MOLECULE_MSIX_TEST_BUILD__ === true;
const testProfile =
  (typeof __MUSIC_MOLECULE_TEST_BUILD__ !== 'undefined' &&
    __MUSIC_MOLECULE_TEST_BUILD__ === true) ||
  process.argv.includes('--test-profile') ||
  process.env.MUSIC_MOLECULE_TEST_PROFILE === '1';

export const paths = appPaths({
  platform: process.platform,
  testProfile,
  msixTestProfile,
  storeProfile,
  beatdropTestProfile,
  env: process.env,
  home: os.homedir(),
  appData: app.getPath('appData'),
  userData: app.getPath('userData'),
  logs: testProfile ? undefined : app.getPath('logs'),
  resources: process.resourcesPath
});

// Keep Windows taskbar grouping stable across the splash and all later windows.
// These IDs match the packaging configurations; they do not change storage paths.
export const windowsApplicationId = storeProfile
  ? 'StuartAmbient.MusicMolecule'
  : beatdropTestProfile
    ? 'com.musicmolecule.beatdrop-test'
    : msixTestProfile
      ? 'com.musicmolecule.msix-test'
      : paths.testProfile
        ? 'com.musicmolecule.test'
        : app.isPackaged
          ? 'com.musicmolecule.app'
          : 'com.musicmolecule.development';

// Configure Electron's storage before any windows or sessions are created.
if (paths.testProfile || paths.storeProfile) {
  for (const folder of [paths.local, paths.userData, paths.logs, paths.playlists])
    fs.mkdirSync(folder, { recursive: true });
  app.setPath('userData', paths.userData);
  app.setPath('sessionData', paths.userData);
  app.setAppLogsPath(paths.logs);
  // Never seed a test profile from a user's live preferences or scan schedule.
  if (!fs.existsSync(paths.preferences))
    fs.writeFileSync(paths.preferences, '{}\n', { flag: 'wx' });
  if (paths.testProfile)
    app.on('browser-window-created', (_event, window) => {
      const title = beatdropTestProfile
        ? 'Music Molecule — BEATDROP TEST'
        : msixTestProfile
          ? 'Music Molecule — MSIX TEST'
          : 'Music Molecule — TEST PROFILE';
      window.setTitle(title);
      window.on('page-title-updated', (event) => {
        event.preventDefault();
        window.setTitle(title);
      });
    });
}
