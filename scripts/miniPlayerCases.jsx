/* global window, document, EventTarget, Event, MouseEvent, requestAnimationFrame */
/* eslint-disable react-refresh/only-export-components -- Disposable UI fixture. */
import React, { act, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import MainNav from '../src/renderer/src/components/MainNav';
import Player from '../src/renderer/src/components/Player';
import Controls from '../src/renderer/src/components/Controls';
import InfiniteList from '../src/renderer/src/components/InfiniteList';
import ArtworkView from '../src/renderer/src/components/ArtworkView';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const audio = Object.assign(new EventTarget(), { currentTime: 75, duration: 243, volume: 0.5 });
const artwork = (width = 400, height = 400) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#172e40"/><rect x="5" y="5" width="${width - 10}" height="${height - 10}" fill="none" stroke="#72d4c5" stroke-width="8"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) * 0.26}" fill="#dcad78"/><text x="50%" y="18%" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="20">EVENING ENSEMBLE</text></svg>`
  );
let state,
  dispatch,
  expands = 0;
const demoTracks = [
  {
    track_id: 'one',
    audiotrack: 'C:/Fixture/Evening Ensemble/01.wav',
    title: 'Light Through the Glass',
    performers: 'The Evening Ensemble',
    album: 'A Small Collection of Quiet Moments'
  },
  {
    track_id: 'two',
    audiotrack: 'C:/Fixture/Evening Ensemble/02.wav',
    title: 'The Last Streetlight',
    performers: 'The Evening Ensemble',
    album: 'A Small Collection of Quiet Moments'
  }
];
const demoAlbums = [
  {
    id: 'album',
    fullpath: 'C:/Fixture/Evening Ensemble',
    foldername: 'Evening Ensemble — A Small Collection of Quiet Moments'
  }
];
window.ipcApi = {
  on: () => () => {},
  getTracks: async () => ({ items: demoTracks, nextCursor: null }),
  getAlbums: async () => ({ items: demoAlbums, nextCursor: null }),
  getPreferences: async () => ({ mainTheme: 'basic' }),
  prepareMusicTracks: async () => ({
    tracks: demoTracks,
    catalogTracks: demoTracks,
    requestedCount: 2,
    unavailableCount: 0,
    missingCatalogCount: 0,
    examples: []
  })
};
function Fixture() {
  const [artworkOpen, setArtworkOpen] = useState(false);
  window.showArtworkPreview = (enabled) => act(async () => setArtworkOpen(enabled));
  const [value, send] = useReducer(reducer, {
    mainTheme: 'basic',
    minimalmode: true,
    minimalmodeInfo: false,
    miniModePlaylist: false,
    library: false,
    player: true,
    home: false,
    active: 'one',
    activeList: 'playlistActive',
    playbackRequest: 1,
    playbackTrack: { track_id: 'one', audiotrack: 'fixture.wav' },
    playlistTracks: demoTracks,
    tracks: demoTracks,
    albums: demoAlbums,
    listType: 'files',
    tracksPageNumber: 0,
    albumsPageNumber: 0,
    tracksShuffle: false,
    listSelections: {},
    pause: true,
    title: 'Light Through the Glass',
    artist: 'The Evening Ensemble',
    album: 'A Small Collection of Quiet Moments',
    cover: artwork(),
    duration: '04:03',
    volume: 0.5,
    audioRef: { current: audio }
  });
  state = value;
  dispatch = send;
  return (
    <MainAudioContext.Provider value={{ state, dispatch }}>
      <div
        className={`container ${state.mainTheme} ${state.minimalmode ? 'container-minimal' : 'container-player'} ${state.miniModePlaylist ? 'container-mini-expanded' : ''}`}
      >
        <MainNav onClick={() => {}} />
        <Player
          onExpandArtwork={() => {
            expands++;
          }}
        />
        <Controls handlePlayerControls={() => {}} />
        {state.miniModePlaylist && <InfiniteList />}
        {artworkOpen && <ArtworkView onExit={() => setArtworkOpen(false)} onControl={() => {}} />}
      </div>
    </MainAudioContext.Provider>
  );
}
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const send = (action) => act(async () => dispatch(action));
const click = (element) => act(async () => element.click());
window.miniPlayerTests = (async () => {
  const root = createRoot(document.getElementById('root'));
  await act(async () =>
    root.render(
      <React.StrictMode>
        <Fixture />
      </React.StrictMode>
    )
  );
  const results = [];
  for (const expanded of [false, true]) {
    await send({ type: 'mini-mode-playlist', miniModePlaylist: expanded, library: expanded });
    assert(
      document.querySelector('#mini-mode').title ===
        (expanded ? 'Full player and Lists' : 'Full player'),
      'Full-player tooltip does not match the destination'
    );
    assert(
      document.querySelector('#mini-mode-playlist').title ===
        (expanded ? 'Hide Lists' : 'Show Lists'),
      'Lists tooltip is missing'
    );
    assert(!document.querySelector('#minimodeinfo'), 'Old information icon remains');
    const button = document.querySelector('.mini-artwork-toggle');
    assert(
      window.getComputedStyle(button).webkitAppRegion === 'no-drag',
      'Artwork click target is a window-drag region'
    );
    await click(button);
    assert(
      button.getAttribute('aria-pressed') === 'true',
      'Artwork click did not open information'
    );
    assert(
      document.querySelector('.mini-track-title').textContent === state.title,
      'Title missing'
    );
    assert(
      document.querySelector('.mini-track-artist').textContent === state.artist,
      'Artist missing'
    );
    assert(
      document.querySelector('.mini-track-album').textContent === state.album,
      'Album missing'
    );
    assert(
      document.querySelector('[aria-label="Elapsed time"]').textContent === '01:15',
      'Elapsed time missing'
    );
    assert(
      document.querySelector('[aria-label="Duration"]').textContent === '04:03',
      'Duration missing'
    );
    assert(!document.querySelector('.minimodeinfo'), 'Old information boxes remain');
    const seek = document.querySelector('.mini-track-info .seekbar-outline');
    const bounds = seek.getBoundingClientRect();
    await act(async () =>
      seek.dispatchEvent(
        new MouseEvent('mousedown', {
          bubbles: true,
          buttons: 1,
          clientX: bounds.left + bounds.width / 2
        })
      )
    );
    await act(async () =>
      seek.dispatchEvent(
        new MouseEvent('mouseup', { bubbles: true, clientX: bounds.left + bounds.width / 2 })
      )
    );
    assert(state.minimalmodeInfo, 'Using the scrubber closed the information panel');
    assert(
      Math.abs(audio.currentTime - 121.5) < 0.5,
      'Scrubber stopped working inside information panel'
    );
    audio.currentTime = 75;
    await act(async () => audio.dispatchEvent(new Event('timeupdate')));
    const volume = document.querySelector('.mini-track-info .volume-outline');
    assert(
      window.getComputedStyle(volume).pointerEvents === 'auto',
      'Volume control is not interactive'
    );
    assert(
      window.getComputedStyle(document.querySelector('.mini-artwork')).objectFit === 'contain',
      'Artwork can be cropped or stretched'
    );
    const image = document.querySelector('.mini-artwork').getBoundingClientRect();
    assert(
      image.width === (expanded ? 380 : 290) && image.height === 290,
      'Artwork does not fit its mini-player area'
    );
    const before = expands;
    await click(document.querySelector('.artwork-expand--mini'));
    assert(
      expands === before + 1 && state.minimalmodeInfo,
      'Artwork expansion toggled information instead'
    );
    await click(button);
    assert(
      !document.querySelector('.mini-track-info'),
      'Second artwork click did not hide information'
    );
    results.push(
      `PASS ${expanded ? 'mini with Lists' : 'mini'}: destination tooltips, image information toggle, elapsed/duration, seeking and complete artwork fit`
    );
  }
  window.setMiniPreview = async ({ expanded, info, landscape, theme = 'basic' }) => {
    await send({ type: 'mini-mode-playlist', miniModePlaylist: expanded, library: expanded });
    await send({ type: 'set-main-theme', mainTheme: theme });
    await send({
      type: 'set-cover',
      cover: artwork(landscape ? 600 : 400, 400),
      request: state.playbackRequest
    });
    await send({ type: 'mini-mode-info', minimalmodeInfo: info });
    await frame();
    await frame();
  };
  return results;
})();
