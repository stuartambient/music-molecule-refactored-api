/* global window,document,Event,setTimeout */
/* eslint-disable react-refresh/only-export-components -- Disposable renderer fixture. */
import { act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import usePlaybackPreferences from '../src/renderer/src/hooks/usePlaybackPreferences';
import PlaybackPreferences from '../src/renderer/src/components/PlaybackPreferences';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
const device = 'wasapi/{fixture-dac}';
let preferences = { playbackBackend: 'mpv', mpvAudioDevice: 'auto' },
  devices = [{ name: device, description: 'USB DAC' }],
  fail = false,
  state;
const listeners = new Map();
window.ipcApi = {
  on: (channel, callback) => {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    listeners.get(channel).add(callback);
    return () => listeners.get(channel).delete(callback);
  },
  getPreferences: async () => ({ ...preferences }),
  savePreferences: async (patch) => {
    preferences = { ...preferences, ...patch };
    return true;
  },
  mpvStatus: async () => ({ available: true }),
  mpvAudioDevices: async () => {
    if (fail) throw new Error('fixture enumeration error');
    return devices;
  }
};
function Fixture() {
  const [value, dispatch] = useReducer(reducer, {
    playbackBackend: 'mpv',
    mpvAudioDevice: 'auto',
    playlistGapless: false,
    playbackRequest: 0,
    listSelections: {},
    mainTheme: 'basic'
  });
  state = value;
  usePlaybackPreferences(value, dispatch);
  return (
    <MainAudioContext.Provider value={{ state: value, dispatch }}>
      <PlaybackPreferences />
    </MainAudioContext.Provider>
  );
}
const wait = async (predicate, message) => {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  throw new Error(message);
};
const choose = async (selector, value) =>
  act(async () => {
    const element = document.querySelector(selector);
    element.value = value;
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
window.audioOutputTests = (async () => {
  const host = document.body.appendChild(document.createElement('div'));
  let root = createRoot(host);
  await act(async () => root.render(<Fixture />));
  await wait(
    () =>
      document.querySelector('#mpv-audio-output') &&
      !document.querySelector('#mpv-audio-output').disabled,
    'Output selector did not load'
  );
  assert(
    document.querySelector('#mpv-audio-output').value === 'auto',
    'System default not selected initially'
  );
  assert(document.body.textContent.includes('USB DAC'), 'Native output description missing');
  await choose('#mpv-audio-output', device);
  await wait(() => preferences.mpvAudioDevice === device, 'Output choice was not saved');
  await act(async () => {
    for (const callback of listeners.get('mpv-audio-devices-changed') || []) callback([]);
  });
  assert(
    document.querySelector('#mpv-audio-output').value === device,
    'Disconnect discarded saved choice'
  );
  assert(
    document.body.textContent.includes('Your saved output is unavailable'),
    'Missing-device feedback absent'
  );
  fail = true;
  await act(async () =>
    [...document.querySelectorAll('button')]
      .find((button) => button.textContent === 'Refresh outputs')
      .click()
  );
  await wait(
    () => document.body.textContent.includes('Could not list audio outputs'),
    'Enumeration failure not reported'
  );
  fail = false;
  await act(async () =>
    [...document.querySelectorAll('button')]
      .find((button) => button.textContent === 'Refresh outputs')
      .click()
  );
  await wait(
    () =>
      !document.body.textContent.includes('Could not list audio outputs') &&
      !document.querySelector('#mpv-audio-output').disabled,
    'Output retry did not finish'
  );
  await choose('#playback-backend', 'builtin');
  assert(
    !document.querySelector('#mpv-audio-output'),
    'mpv output controls appeared for built-in playback'
  );
  await choose('#playback-backend', 'mpv');
  await wait(
    () =>
      document.querySelector('#mpv-audio-output') &&
      !document.querySelector('#mpv-audio-output').disabled,
    'Switching back lost output controls'
  );
  assert(state.mpvAudioDevice === device, 'Switching engines discarded output choice');
  await act(async () => root.unmount());
  root = createRoot(host);
  await act(async () => root.render(<Fixture />));
  await wait(
    () => document.querySelector('#mpv-audio-output')?.value === device,
    'Restart did not restore saved output'
  );
  await choose('#mpv-audio-output', 'auto');
  await wait(
    () => preferences.mpvAudioDevice === 'auto',
    'Returning to System default was not saved'
  );
  await act(async () => root.unmount());
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Output event subscriptions leaked'
  );
  return [
    'PASS output selection, persistence, missing-device state, refresh errors and retry',
    'PASS output choice survives engine switches and renderer restart; System default can be restored'
  ];
})();
