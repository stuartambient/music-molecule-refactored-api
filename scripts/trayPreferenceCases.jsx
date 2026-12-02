/* global window, document */
import { act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import usePlaybackPreferences from '../src/renderer/src/hooks/usePlaybackPreferences.jsx';
import useTrayPlayback from '../src/renderer/src/hooks/useTrayPlayback.js';
import PlaybackPreferences from '../src/renderer/src/components/PlaybackPreferences.jsx';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let preferences = {},
  fail = false,
  current;
const saves = [],
  runtime = [];
window.ipcApi = {
  on: () => () => {},
  mpvStatus: async () => ({ available: false }),
  getPreferences: async () => preferences,
  savePreferences: async (patch) => {
    saves.push(patch);
    if (fail) return false;
    preferences = { ...preferences, ...patch };
    return true;
  },
  updateTrayPlayback: (value) => runtime.push(value)
};
export function Fixture() {
  const [state, dispatch] = useReducer(reducer, {
    playbackBackend: 'builtin',
    playlistGapless: false,
    mpvAudioDevice: 'auto',
    trayPopupKeepOpen: false,
    trayPopupPreferenceRevision: 0
  });
  current = state;
  usePlaybackPreferences(state, dispatch);
  useTrayPlayback(state, dispatch);
  return (
    <MainAudioContext.Provider value={{ state, dispatch }}>
      <PlaybackPreferences />
    </MainAudioContext.Provider>
  );
}
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
window.trayPreferenceTests = (async () => {
  let host = document.createElement('div');
  document.body.append(host);
  let root = createRoot(host);
  await act(async () => root.render(<Fixture />));
  const checkbox = () => host.querySelector('#tray-popup-keep-open');
  assert(
    !checkbox().checked && saves.length === 0,
    'Missing preference should default to hover without saving'
  );
  await act(async () => checkbox().click());
  assert(
    preferences.trayPopupKeepOpen === true && runtime.at(-1).keepOpen === true,
    'Checkbox did not save and apply policy'
  );
  await act(async () => root.unmount());
  host.remove();
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<Fixture />));
  assert(
    checkbox().checked && current.trayPopupKeepOpen === true && runtime.at(-1).keepOpen === true,
    'Reopening app lost saved policy'
  );
  fail = true;
  await act(async () => checkbox().click());
  assert(
    runtime.at(-1).keepOpen === false && preferences.trayPopupKeepOpen === true,
    'Failed save should still apply session policy'
  );
  assert(current.musicNotice?.title === 'Tray popup setting', 'Save failure was not reported');
  await act(async () => root.unmount());
  return [
    'PASS tray preference checkbox saves, restores on remount, updates runtime and reports failed saves'
  ];
})();
