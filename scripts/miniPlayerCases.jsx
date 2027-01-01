/* global window, document, EventTarget, Event, PointerEvent, requestAnimationFrame, getComputedStyle */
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
window.readSliderValues = () => ({ volume: audio.volume, position: audio.currentTime });
const artwork = (width = 400, height = 400) =>
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#172e40"/><rect x="5" y="5" width="${width - 10}" height="${height - 10}" fill="none" stroke="#72d4c5" stroke-width="8"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) * 0.26}" fill="#dcad78"/><text x="50%" y="18%" text-anchor="middle" fill="#fff" font-family="sans-serif" font-size="20">EVENING ENSEMBLE</text></svg>`
  );
let state,
  dispatch,
  expands = 0,
  equalizerOpens = 0;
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
  openEqualizer: async () => {
    equalizerOpens++;
  },
  on: () => () => {},
  getTracks: async () => ({ items: demoTracks, nextCursor: null }),
  getAlbums: async () => ({ items: demoAlbums, nextCursor: null }),
  getPreferences: async () => ({ mainTheme: 'basic' }),
  loadLikedTracks: async () => ({
    tracks: [
      { ...demoTracks[0], like: 1 },
      {
        ...demoTracks[0],
        track_id: 'hidden-liked',
        title: 'A like beyond the visible page',
        like: 1
      }
    ],
    requestedCount: 2,
    unavailableCount: 0,
    missingCatalogCount: 0,
    examples: []
  }),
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
  const [listsLoading, setListsLoading] = useState(false);
  window.setListsLoading = (value) => act(async () => setListsLoading(value));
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
    playbackTrack: demoTracks[0],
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
        <MainNav onClick={() => {}} compactListsLoading={listsLoading} />
        <Player
          onExpandArtwork={() => {
            expands++;
          }}
        />
        <Controls handlePlayerControls={() => {}} />
        {(state.miniModePlaylist || (!state.minimalmode && state.library)) && <InfiniteList />}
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
  const eq = document.querySelector('.compact-equalizer-shortcut button');
  assert(eq?.title === 'Equalizer — Off', 'Compact equalizer shortcut is missing');
  await click(eq);
  assert(equalizerOpens === 1, 'Equalizer shortcut did not request its window');
  const eqBox = eq.getBoundingClientRect();
  assert(
    eqBox.width > 0 &&
      eqBox.right < document.querySelector('.main-nav--right-minimal').getBoundingClientRect().left,
    'Equalizer overlaps Compact window controls'
  );
  results.push('PASS Compact equalizer opens independently and fits beside window controls');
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
        new PointerEvent('pointerdown', {
          bubbles: true,
          buttons: 1,
          clientX: bounds.left + bounds.width / 2
        })
      )
    );
    await act(async () =>
      seek.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, clientX: bounds.left + bounds.width / 2 })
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
      image.width === 290 && image.height === 290,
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
  await click(
    [...document.querySelectorAll('.tabs .tab')].find((tab) => tab.textContent === 'playlist')
  );
  let likedButton = document.querySelector('button[aria-label="Load liked tracks"]');
  assert(likedButton?.title === 'Load liked tracks', 'Liked Playlist button has no tooltip');
  const previousRequest = state.playbackRequest;
  await click(likedButton);
  for (
    let attempt = 0;
    attempt < 40 && !state.playlistTracks.some((track) => track.track_id === 'hidden-liked');
    attempt++
  )
    await act(async () => {
      await frame();
    });
  assert(
    state.playlistTracks.every((track) => track.like === 1),
    'Heart loaded unliked tracks'
  );
  assert(
    state.playlistTracks.some((track) => track.track_id === 'hidden-liked'),
    'Heart only loaded visible tracks'
  );
  assert(
    state.pause && state.playbackRequest === previousRequest,
    'Heart started or restarted playback'
  );
  results.push(
    'PASS Playlist heart loads only likes, including tracks beyond the visible page, without autoplay'
  );
  const loadLikes = window.ipcApi.loadLikedTracks;
  const previousRows = state.playlistTracks;
  await send({
    type: 'playlist-shuffle',
    order: previousRows.map((_, i) => previousRows.length - 1 - i)
  });
  const shuffledLikes = state.playlistTracks;
  let repeatLoads = 0;
  window.ipcApi.loadLikedTracks = (...args) => {
    repeatLoads++;
    return loadLikes(...args);
  };
  await click(likedButton);
  assert(
    repeatLoads === 0 &&
      state.playlistTracks === shuffledLikes &&
      state.playbackRequest === previousRequest,
    'An already-open liked Playlist was loaded again'
  );
  assert(
    likedButton.disabled && likedButton.getAttribute('aria-pressed') === 'true',
    'Loaded liked Playlist is not marked'
  );
  results.push('PASS reopening liked Playlist preserves its rows, shuffle order and playback');
  await send({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false });
  await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
  likedButton = document.querySelector('#playlist-liked');
  await click(likedButton);
  assert(
    repeatLoads === 0 && state.playlistTracks === shuffledLikes,
    'Reopening Compact Lists reloaded liked tracks'
  );
  window.ipcApi.loadLikedTracks = loadLikes;
  await send({ type: 'load-playlist', playlistTracks: demoTracks });
  let progressListener;
  let removedProgressListener = false;
  window.ipcApi.on = (channel, listener) => {
    if (channel !== 'playlist-load-progress') return () => {};
    progressListener = listener;
    return () => {
      removedProgressListener = true;
      progressListener = null;
    };
  };
  let completeLoad;
  let loadingRequestId;
  window.ipcApi.loadLikedTracks = (requestId) =>
    new Promise((resolve) => {
      completeLoad = resolve;
      loadingRequestId = requestId;
      progressListener({ requestId: 'obsolete', tracks: [demoTracks[1]], checked: 1, total: 2 });
      progressListener({
        requestId,
        tracks: [{ ...demoTracks[0], like: 1 }],
        checked: 1,
        total: 2
      });
    });
  await click(likedButton);
  assert(
    state.playlistTracks.length === 1 && state.playlistTracks[0].track_id === 'one',
    'First checked batch was not displayed'
  );
  assert(
    document.querySelector('.playlist-loading--progress')?.textContent.includes('1 of 2 checked'),
    'Progress is missing while rows load'
  );
  const status = document.querySelector('.playlist-loading--progress');
  const statusRect = status.getBoundingClientRect();
  const listRect = document.querySelector('.results').getBoundingClientRect();
  const spinnerRect = status.querySelector('.spinner-5').getBoundingClientRect();
  assert(
    statusRect.top >= listRect.top && statusRect.bottom <= listRect.bottom,
    'Loading indicator is clipped outside the visible list'
  );
  assert(
    spinnerRect.width >= 20 && spinnerRect.height >= 20,
    'Loading spinner is too small to see'
  );
  assert(
    document.querySelector('.playlist-list').getBoundingClientRect().top >= statusRect.bottom,
    'Loading indicator covers playable rows'
  );
  assert(likedButton.disabled, 'Heart enabled before loading finished');
  await act(async () => {
    const result = await loadLikes();
    progressListener({
      requestId: loadingRequestId,
      tracks: [result.tracks[1]],
      checked: 2,
      total: 2
    });
    completeLoad({ ...result, tracks: [], streamed: true });
  });
  assert(state.playlistTracks.length === 2, 'Completion lost tracks');
  assert(
    removedProgressListener && !document.querySelector('.playlist-loading'),
    'Completed load retained its spinner or listener'
  );
  results.push(
    'PASS checked batches appear before completion, show progress and ignore obsolete request events'
  );
  window.ipcApi.loadLikedTracks = loadLikes;
  await send({ type: 'load-playlist', playlistTracks: [...demoTracks] });
  let finishLikes;
  window.ipcApi.loadLikedTracks = () =>
    new Promise((resolve) => {
      finishLikes = resolve;
    });
  await click(likedButton);
  await send({ type: 'load-playlist', playlistTracks: demoTracks });
  await act(async () => finishLikes(await loadLikes()));
  assert(state.playlistTracks === demoTracks, 'A stale likes response replaced a newer Playlist');
  assert(!likedButton.disabled, 'Heart stayed disabled after a stale request');
  window.ipcApi.loadLikedTracks = loadLikes;
  await click(likedButton);
  results.push('PASS a delayed liked-tracks result preserves a newer Playlist');
  window.checkPlaylistActionsFit = () => {
    const menu = document.querySelector('.media-menu'),
      actions = document.querySelector('.playlist-actions');
    const area = menu.getBoundingClientRect(),
      controls = actions.getBoundingClientRect();
    assert(
      controls.left >= area.left && controls.right <= area.right && controls.bottom <= area.bottom,
      'Playlist heart pushes actions outside the toolbar'
    );
    for (const tab of menu.querySelectorAll('.tab')) {
      const bounds = tab.getBoundingClientRect();
      assert(
        bounds.left >= area.left && bounds.right <= area.right,
        'Playlist heart pushes tabs outside the toolbar'
      );
      assert(
        bounds.top >= controls.bottom || bounds.left >= controls.right,
        'Playlist heart overlaps tabs'
      );
    }
    return true;
  };
  window.checkPlaylistActionsFit();
  window.checkCompactListFit = () => {
    const container = document.querySelector('.container');
    assert(container.getBoundingClientRect().width === 290, 'Compact width changed with Lists');
    const list = document.querySelector('.playlist-list');
    assert(list.scrollWidth <= list.clientWidth + 1, 'Compact Playlist needs horizontal scrolling');
    for (const row of list.querySelectorAll('.item')) {
      assert(row.getBoundingClientRect().height <= 40, 'Compact row is not slim');
      const fields = [...row.querySelectorAll('.track-core .track-field-value')];
      assert(
        fields.length === 3 &&
          fields.every(
            (field) =>
              Math.abs(field.getBoundingClientRect().top - fields[0].getBoundingClientRect().top) <
              1
          ),
        'Compact metadata is not on one line'
      );
      assert(
        row.querySelector('.track-details').title.includes(' · '),
        'Full row hover text is missing'
      );
      assert(
        fields.every((field) => field.parentElement.title.includes(field.textContent)),
        'Full field hover text is missing'
      );
    }
    window.checkPlaylistActionsFit();
    return true;
  };
  window.checkCompactSearchFit = async () => {
    for (const listType of ['files', 'albums']) {
      await send({ type: 'set-list-type', listType });
      await frame();
      await frame();
      const menu = document.querySelector('.media-menu').getBoundingClientRect();
      const search = document.querySelector('.search-field').getBoundingClientRect();
      assert(
        search.left >= menu.left && search.right <= menu.right,
        'Compact search extends outside the window'
      );
      for (const tab of document.querySelectorAll('.tabs .tab'))
        assert(tab.getBoundingClientRect().top >= search.bottom, 'Compact tabs overlap search');
      const follow = document.querySelector('.compact-follow-track');
      assert(
        Boolean(follow) === (listType === 'files'),
        'Follow control appears on the wrong Compact tab'
      );
      if (follow) {
        const rect = follow.getBoundingClientRect();
        const tabs = document.querySelector('.tabs').getBoundingClientRect();
        const sort = document.querySelector('.compact-sort-menu').getBoundingClientRect();
        assert(
          rect.width > 0 &&
            rect.left >= menu.left &&
            rect.right <= sort.left &&
            sort.right <= tabs.left,
          'Compact follow/sort controls overlap at 290px'
        );
        assert(
          follow.title && follow.getAttribute('aria-label') === 'Follow playing track',
          'Follow control has no explanation'
        );
      }
      const sorts = document.querySelectorAll('.compact-sort-menu button');
      const sortBox = document.querySelector('.compact-sort-menu').getBoundingClientRect();
      const tabBox = document.querySelector('.tabs').getBoundingClientRect();
      assert(
        sorts.length === 2 && sortBox.right <= tabBox.left,
        'Compact sort arrows are not to the left of the tabs'
      );
      assert(
        [...sorts].every(
          (button) =>
            button.title &&
            button.getAttribute('aria-label') &&
            button.getBoundingClientRect().width <= 24
        ),
        'Compact sort controls are missing tooltips or too wide'
      );
      const list = document.querySelector(listType === 'files' ? '.files-list' : '.albums-list');
      assert(list.scrollWidth <= list.clientWidth + 1, 'Compact list extends beyond 290px');
      if (listType === 'albums') {
        const expand = document.querySelector('.albums-list .item-albumtrack');
        if (expand && !document.querySelector('.albums-list .albumtrack')) await click(expand);
        await frame();
        await frame();
        for (const button of document.querySelectorAll('.albums-list .album-add-track'))
          assert(
            button.getBoundingClientRect().right <= list.getBoundingClientRect().right,
            'Expanded album controls extend outside Compact'
          );
      }
    }
    await send({ type: 'set-list-type', listType: 'playlist' });
    return true;
  };
  window.setFullPlaylistPreview = async () => {
    await send({ type: 'player-minimode', minimalmode: false, player: true, home: false });
    await send({ type: 'mini-mode-playlist', miniModePlaylist: false, library: true });
    await send({ type: 'set-list-type', listType: 'playlist' });
    await frame();
    await frame();
  };
  window.setMiniPreview = async ({ expanded, info, landscape, theme = 'basic' }) => {
    await send({ type: 'duration', duration: '04:03' });
    await send({ type: 'player-minimode', minimalmode: true, player: true, home: false });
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
  await send({ type: 'player-minimode', minimalmode: true, player: true, home: false });
  await send({ type: 'mini-mode-playlist', miniModePlaylist: true, library: true });
  await window.setListsLoading(true);
  const listsButton = document.querySelector('#mini-mode-playlist');
  assert(listsButton.getAttribute('aria-busy') === 'true', 'Lists opening has no busy state');
  assert(
    getComputedStyle(listsButton.querySelector('svg')).animationName === 'compact-lists-opening',
    'Lists opening icon does not rotate'
  );
  await window.setListsLoading(false);
  assert(!listsButton.classList.contains('is-loading'), 'Lists icon kept rotating after ready');
  await send({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false });
  assert(
    getComputedStyle(listsButton.querySelector('svg')).animationName === 'none',
    'Closed Lists icon is animated'
  );
  results.push(
    'PASS Compact Lists icon rotates during opening and remains still after ready or closed'
  );
  // The preceding playlist checks can unload playback; this check requires a selected track.
  await send({
    type: 'select-track',
    track: demoTracks[0],
    index: 0,
    list: 'playlistActive',
    queue: demoTracks,
    play: true
  });
  for (const minimalmode of [false, true]) {
    await send({ type: 'player-minimode', minimalmode, player: true, home: false });
    await send({ type: 'set-cover', cover: 'not available', request: state.playbackRequest });
    const empty = document.querySelector('.player-no-artwork');
    assert(
      empty?.textContent === 'No artwork available',
      'Selected track without artwork has no explanation'
    );
    assert(!document.querySelector('.artwork-expand'), 'Missing artwork still offers expansion');
    await send({ type: 'reset', pause: true });
    assert(
      !document.querySelector('.player-no-artwork'),
      'Idle player shows an unnecessary missing-artwork message'
    );
    await send({
      type: 'select-track',
      track: demoTracks[0],
      index: 0,
      list: 'playlistActive',
      queue: demoTracks,
      play: true
    });
  }
  results.push(
    'PASS full and Compact players explain missing track artwork and keep idle players quiet'
  );
  return results;
})();
