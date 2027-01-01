/* global window, document, EventTarget, HTMLInputElement, Event, setTimeout, getComputedStyle */
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Player from '../src/renderer/src/components/Player';
import App from '../src/renderer/src/App';
import Extras from '../src/renderer/src/components/Extras';
import Controls from '../src/renderer/src/components/Controls';
import MainNav from '../src/renderer/src/components/MainNav';
import Equalizer from '../src/renderer/src/Equalizer';
import { EqualizerPanelContext } from '../src/renderer/src/equalizerPanelContext';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import { createEqualizerStore } from '../src/main/equalizerStore';
import '../src/renderer/src/assets/index.css';
import '../src/renderer/src/App.css';
import '../src/renderer/src/appstyles/mainThemes.css';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw Error(message);
};
const audio = Object.assign(new EventTarget(), { currentTime: 75, duration: 243, volume: 0.5 });
const art =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#113b66"/><stop offset="1" stop-color="#8b386b"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="140" r="80" fill="none" stroke="#78d4eb" stroke-width="2"/><circle cx="150" cy="140" r="56" fill="none" stroke="#ff91ca" stroke-width="3"/><text x="150" y="258" fill="white" text-anchor="middle" font-family="sans-serif" font-size="15">EVENING ENSEMBLE</text></svg>'
  );
let preferences = {},
  nativeOpens = 0;
const listeners = new Set();
const store = createEqualizerStore({
  getPreferences: async () => preferences,
  savePreferences: async (patch) => {
    preferences = { ...preferences, ...patch };
    return true;
  },
  apply: async () => {},
  onChange: (settings) =>
    listeners.forEach((fn) => fn({ settings, engine: 'mpv', available: true, theme: 'basic' }))
});
const read = async () => ({
  settings: await store.read(),
  engine: 'mpv',
  available: true,
  theme: 'basic'
});
window.ipcApi = {
  on: (channel, callback) => {
    if (channel === 'equalizer-state') listeners.add(callback);
    return () => listeners.delete(callback);
  },
  getEqualizer: read,
  updateEqualizer: async (command) => {
    await store.update(command);
    return read();
  },
  openEqualizer: async () => {
    nativeOpens++;
  }
};
let setView;
export function Fixture() {
  const [view, set] = useState({ compact: false, open: false, theme: 'basic', library: false });
  setView = set;
  const state = {
    mainTheme: view.theme,
    minimalmode: view.compact,
    minimalmodeInfo: false,
    library: view.library,
    player: true,
    home: false,
    miniModePlaylist: false,
    active: 'one',
    title: 'Light Through the Glass',
    artist: 'The Evening Ensemble',
    album: 'Quiet Moments',
    duration: '04:03',
    pause: false,
    volume: 0.5,
    audioRef: { current: audio },
    cover: art,
    playbackTrack: { track_id: 'one' },
    playlistTracks: []
  };
  const toggle = () => set((previous) => ({ ...previous, open: !previous.open }));
  return (
    <MainAudioContext.Provider value={{ state, dispatch: () => {} }}>
      <EqualizerPanelContext.Provider value={{ open: view.open, toggle }}>
        <div
          className={`container ${view.theme} ${view.compact ? 'container-minimal' : view.library ? 'container-player' : 'container-centered'} ${view.open ? 'has-equalizer-panel' : ''}`}
        >
          {(view.compact || view.library) && <MainNav onClick={() => {}} />}
          <Player onExpandArtwork={() => {}}>
            {!view.compact && (
              <>
                <Controls handlePlayerControls={() => {}} />
                <Extras handlePlayerControls={() => {}} />
              </>
            )}
          </Player>
          {view.compact && <Controls handlePlayerControls={() => {}} />}
          {view.open && (
            <div
              className={
                view.compact
                  ? 'docked-equalizer-panel compact-equalizer-panel'
                  : 'docked-equalizer-panel regular-equalizer-panel'
              }
            >
              <Equalizer embedded onClose={toggle} />
            </div>
          )}
          {view.library && (
            <div style={{ gridColumn: 2, gridRow: 3, background: 'var(--ui-raised)' }}>
              Lists remain here
            </div>
          )}
        </div>
      </EqualizerPanelContext.Provider>
    </MainAudioContext.Provider>
  );
}
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 180));
  });
const click = (element) => act(async () => element.click());
const root = createRoot(document.getElementById('root'));
window.prepareEmbeddedEq = async (view) => {
  await act(async () => root.render(<Fixture />));
  await act(async () =>
    setView({ compact: false, open: true, theme: 'basic', library: false, ...view })
  );
  await settle();
};
const box = (element) => element.getBoundingClientRect();
window.checkEmbeddedEqFit = async (compact) => {
  const panel = document.querySelector(
    compact ? '.compact-equalizer-panel' : '.regular-equalizer-panel'
  );
  const surface = panel.querySelector('.equalizer-page');
  assert(
    !document.documentElement.dataset.equalizerSurface,
    'Embedded EQ changed the document surface'
  );
  assert(
    surface.scrollHeight <= surface.clientHeight + 1,
    'EQ panel needs scrolling: ' +
      JSON.stringify({ height: surface.clientHeight, scroll: surface.scrollHeight })
  );
  assert(surface.scrollWidth <= surface.clientWidth + 1, 'EQ panel needs horizontal scrolling');
  for (const input of surface.querySelectorAll('input[type=range]')) {
    const b = box(input),
      p = box(panel);
    assert(
      b.top >= p.top && b.bottom <= p.bottom && b.left >= p.left && b.right <= p.right,
      'Band is clipped'
    );
  }
  if (compact) {
    assert(box(panel).top === 350, 'Compact EQ moved the player instead of extending below it');
    assert(box(panel).bottom === 550, 'Compact EQ exceeds its native window');
  } else {
    assert(
      Math.abs(box(panel).top - box(document.querySelector('.audio-player')).bottom) < 1,
      'Regular EQ is not attached below the whole player'
    );
    assert(
      getComputedStyle(document.querySelector('.metadata')).visibility === 'visible',
      'Regular EQ hides metadata'
    );
    assert(
      box(panel).top >= box(document.querySelector('.controls')).bottom,
      'Regular EQ covers playback controls'
    );
  }
  assert(document.querySelectorAll('input[type=range]').length === 11, 'Missing embedded bands');
  return true;
};
window.runEmbeddedEqBehavior = async () => {
  const icon = () => document.querySelector('.equalizer-button');
  await click(document.querySelector('.equalizer-enable input'));
  await click(icon()); // Close immediately, while the debounced change is pending.
  await settle();
  assert(!document.querySelector('.compact-equalizer-panel'), 'Icon did not close EQ');
  assert(
    preferences.equalizer.enabled && icon().classList.contains('is-enabled'),
    'Closing disabled EQ or lost its pending change'
  );

  await click(icon());
  await settle();
  assert(icon().getAttribute('aria-expanded') === 'true', 'Icon did not reopen EQ');
  await click(
    [...document.querySelectorAll('.equalizer-presets button')].find(
      (b) => b.textContent === 'Save…'
    )
  );
  const name = document.querySelector('[aria-label="Preset name"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
      name,
      'Evening listening'
    );
    name.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(
    [...document.querySelectorAll('.equalizer-save button')].find((b) => b.textContent === 'Save')
  );
  await settle();
  assert(
    preferences.equalizer.presets[0].name === 'Evening listening',
    'Embedded preset naming failed'
  );
  const surface = document.querySelector('.equalizer-page');
  assert(surface.scrollHeight <= surface.clientHeight + 1, 'Preset editor needs scrolling');
  await click(
    [...document.querySelectorAll('.equalizer-presets button')].find(
      (b) => b.textContent === 'Back'
    )
  );
  assert(
    audio.currentTime === 75 && nativeOpens === 0,
    'Embedded EQ affected playback or opened a separate window'
  );
  return true;
};

function ActualAppFixture() {
  const [view, set] = useState({ compact: false, library: false });
  setView = set;
  const state = {
    mainTheme: 'basic',
    minimalmode: view.compact,
    minimalmodeInfo: false,
    library: view.library,
    player: true,
    home: false,
    update: false,
    tagEditor: false,
    miniModePlaylist: false,
    active: 'one',
    activeList: 'playlistActive',
    title: 'Light Through the Glass',
    artist: 'The Evening Ensemble',
    album: 'Quiet Moments',
    duration: '04:03',
    pause: false,
    volume: 0.5,
    audioRef: { current: audio },
    cover: art,
    playbackTrack: { track_id: 'one' },
    playlistTracks: [],
    tracks: [],
    albums: [],
    covers: [],
    coversPageNumber: 0,
    coversSearchField: 'metadata',
    coversSearchTerm: '',
    coversDateSort: 'DESC',
    coversMissingReq: 'not-requested',
    tracksPageNumber: 0,
    albumsPageNumber: 0,
    listType: 'playlist',
    listSelections: {},
    listScroll: true,
    playlistLoading: false
  };
  return (
    <MainAudioContext.Provider value={{ state, dispatch: () => {}, startupReady: false }}>
      <App />
    </MainAudioContext.Provider>
  );
}
window.checkActualEqApp = async () => {
  const modes = [],
    requests = [],
    closeListeners = new Set();
  const priorOn = window.ipcApi.on;
  Object.assign(window.ipcApi, {
    getPreferences: async () => ({ mainTheme: 'basic' }),
    getTracks: async () => ({ items: [], nextCursor: null }),
    getAlbums: async () => ({ items: [], nextCursor: null }),
    getCovers: async () => ({ items: [], nextCursor: null }),
    screenMode: (mode) => modes.push(mode),
    companionListsState: () => {},
    hideEqualizer: async () => true,
    setAttachedEqualizer: async (value) => {
      requests.push(value);
      return true;
    },
    on: (channel, callback) => {
      if (channel !== 'attached-equalizer-hidden') return priorOn(channel, callback);
      closeListeners.add(callback);
      return () => closeListeners.delete(callback);
    }
  });
  await act(async () => root.render(<ActualAppFixture />));
  await settle();
  assert(modes.at(-1) === 'player', 'Actual App started in the wrong native mode');
  await click(document.querySelector('.extras .equalizer-button'));
  await settle();
  assert(
    modes.at(-1) === 'player' && requests.at(-1).visible,
    'Regular EQ resized the player or did not request the attached window'
  );
  assert(requests.at(-1).width === 300, 'Regular attached EQ width does not match the player');
  assert(
    !document.querySelector('.regular-equalizer-panel') &&
      !document.querySelector('.has-equalizer-panel'),
    'Regular EQ still creates space across the main window'
  );
  await act(async () => setView({ compact: true, library: false }));
  await settle();
  assert(
    modes.at(-1) === 'mini-equalizer' &&
      document.querySelector('.compact-equalizer-panel') &&
      !requests.at(-1).visible,
    'Compact did not replace attached EQ with its inline panel'
  );
  await click(document.querySelector('.compact-equalizer-shortcut button'));
  await settle();
  assert(
    modes.at(-1) === 'mini' && !document.querySelector('.compact-equalizer-panel'),
    'Compact icon did not close EQ'
  );
  await click(document.querySelector('.compact-equalizer-shortcut button'));
  await settle();
  await act(async () => setView({ compact: false, library: true }));
  await settle();
  assert(
    modes.at(-1) === 'player-library' && requests.at(-1).visible,
    'Regular Lists EQ altered the native main window mode'
  );
  assert(
    requests.at(-1).width === 300 && requests.at(-1).top === 500,
    'Attached EQ did not anchor below the left player'
  );
  await act(async () => closeListeners.forEach((callback) => callback()));
  await settle();
  assert(
    !requests.at(-1).visible &&
      document.querySelector('.extras .equalizer-button').getAttribute('aria-expanded') === 'false',
    'Attached EQ close did not update the player icon'
  );
  assert(preferences.equalizer.enabled, 'Closing attached EQ disabled its effect');
  assert(nativeOpens === 0, 'Regular player opened the floating Covers EQ');
  return true;
};
