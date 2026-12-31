/* global window, document, setTimeout, Event */
/* eslint-disable react-refresh/only-export-components -- Disposable UI fixture. */
import { act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import InfiniteList from '../src/renderer/src/components/InfiniteList';
import { ContextMenuListener } from '../src/renderer/src/ContextMenuListener';
import { getPlaybackQueue } from '../src/renderer/src/utility/playbackState';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const row = (id, title) => ({
  track_id: id,
  title,
  audiotrack: 'C:/Fixture/' + id + '.flac',
  performers: 'The Evening Ensemble',
  album: 'A Small Collection',
  like: 0
});
const original = [
  row('original-a', 'Light Through the Glass'),
  row('original-b', 'The Last Streetlight')
];
const results = Array.from({ length: 40 }, (_, index) =>
  row('result-' + index, 'Search match ' + (index + 1))
);
const menus = [];
const listeners = new Map();
const edited = [];
let resolveSearch;
window.ipcApi = {
  on: (channel, handler) => {
    listeners.set(channel, handler);
    return () => listeners.delete(channel);
  },
  prepareMusicTracks: async ({ tracks }) => ({
    tracks,
    requestedCount: tracks.length,
    unavailableCount: 0,
    missingCatalogCount: 0,
    examples: []
  }),
  openTrackEditor: async (id) => {
    edited.push(id);
  },
  getTracks: async (_cursor, term) => {
    if (term === 'other')
      return new Promise((resolve) => {
        resolveSearch = resolve;
      });
    return { items: term === 'none' ? [] : [...original, ...results], nextCursor: null };
  },
  getAlbums: async () => ({ items: [], nextCursor: null }),
  showContextMenu: (...args) => menus.push(args),
  showTextInputMenu() {}
};
let current, dispatch;
function Fixture({ theme = 'basic', compact = false, docked = true }) {
  const [state, send] = useReducer(reducer, {
    tracks: [...original, ...results],
    albums: [],
    playlistTracks: [],
    playbackQueue: original,
    playbackTrack: original[0],
    active: original[0].track_id,
    activeList: 'tracklistActive',
    newtrack: 0,
    playbackRequest: 7,
    pause: false,
    playbackError: null,
    playbackStartTime: 31,
    tracksPageNumber: 0,
    albumsPageNumber: 0,
    tracksRevision: 0,
    albumsRevision: 0,
    tracksShuffle: false,
    tracksHasMore: false,
    pendingAdvance: null,
    listSelections: { tracklistActive: { trackId: original[0].track_id, index: 0, position: 31 } },
    listType: 'files',
    library: true,
    player: compact,
    minimalmode: compact,
    miniModePlaylist: compact,
    listScroll: true,
    trackProblems: {},
    playlistGapless: false,
    mainTheme: theme
  });
  current = state;
  dispatch = send;
  return (
    <MainAudioContext.Provider value={{ state: { ...state, mainTheme: theme }, dispatch: send }}>
      <div
        className={
          'search-fixture ' + (compact ? 'container-mini-expanded compact-lists ' : '') + theme
        }
        data-docked={compact ? docked : undefined}
      >
        <ContextMenuListener>
          <InfiniteList />
        </ContextMenuListener>
      </div>
    </MainAudioContext.Provider>
  );
}
const root = createRoot(document.getElementById('root'));
const wait = async () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
const click = async (element) => {
  assert(element, 'Missing click target');
  await act(async () => {
    element.click();
  });
};
const pin = () => document.querySelector('.search-playback-track');
const submit = async (term) => {
  await act(async () => {
    const input = document.querySelector('input[name=textsearch]');
    input.value = term;
    input.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  if (term === 'other') {
    await act(async () => {
      resolveSearch({ items: results, nextCursor: null });
    });
  }
  await wait();
};
window.trackSearchTests = (async () => {
  const passes = [];
  await act(async () => {
    root.render(<Fixture />);
  });
  await wait();
  assert(!pin(), 'Unfiltered catalog must not add a pinned row');
  await submit('other');
  assert(
    pin()?.textContent.includes(original[0].title),
    'Missing current track above search results'
  );
  assert(
    current.active === original[0].track_id && !current.pause && current.playbackRequest === 7,
    'Searching changed or restarted playback'
  );
  assert(
    current.playbackStartTime === 31 && getPlaybackQueue(current) === original,
    'Search row changed the playback position or queue'
  );
  assert(
    current.tracks.length === 40 && current.tracks[0].track_id === 'result-0',
    'Pinned playback must not be inserted into result pages'
  );
  const before = pin().getBoundingClientRect();
  const scroller = document.querySelector('.files-list');
  await act(async () => {
    scroller.scrollTop = 600;
    scroller.dispatchEvent(new Event('scroll'));
  });
  await wait();
  assert(
    Math.abs(pin().getBoundingClientRect().top - before.top) < 1,
    'Current track scrolled away with the results'
  );
  passes.push(
    'PASS current playback and queue survive search; pinned row stays visible during scrolling'
  );
  await click(pin().querySelector('.track-details'));
  assert(
    current.playbackRequest === 7 && current.active === original[0].track_id,
    'Clicking pinned row restarted playback or selected a search-result index'
  );
  await click(pin().querySelector('.item-menu > div'));
  assert(
    menus[0][0] === original[0].track_id && menus[0][1] === 'files',
    'Pinned menu used the wrong track or list type'
  );
  await act(async () => {
    listeners.get('context-menu-command')({
      command: 'add-track-to-playlist',
      context: { id: original[0].track_id }
    });
  });
  assert(
    current.playlistTracks[0]?.track_id === original[0].track_id &&
      current.active === original[0].track_id &&
      current.playbackRequest === 7,
    'Adding the pinned track to Playlist failed or disturbed playback'
  );
  await act(async () => {
    listeners.get('context-menu-command')({
      command: 'edit-track-metadata',
      context: { id: original[0].track_id }
    });
  });
  assert(edited[0] === original[0].track_id, 'Pinned metadata menu opened the wrong track');
  passes.push(
    'PASS pinned row is safe to click; Add to Playlist and Edit metadata use the playing track'
  );
  await act(async () => {
    dispatch({ type: 'advance-track', direction: 1, play: true });
  });
  assert(
    current.active === original[1].track_id && pin()?.textContent.includes(original[1].title),
    'Next track did not follow the original queue or refresh the pinned row'
  );
  await act(async () => {
    scroller.scrollTop = 0;
    scroller.dispatchEvent(new Event('scroll'));
  });
  await wait();
  await click(document.getElementById('result-0'));
  assert(
    current.active === 'result-0' && current.newtrack === 0 && !pin(),
    'Selecting a search result used an offset index or left a duplicate pin'
  );
  passes.push('PASS track advance updates the pin; selecting a search result keeps its real index');
  await submit('none');
  assert(
    pin() && document.querySelector('.tracks-search-empty')?.textContent === 'No search results',
    'No-match search hid the current track or omitted the empty-results message'
  );
  const empty = document.querySelector('.tracks-search-empty').getBoundingClientRect();
  assert(
    empty.top >= pin().getBoundingClientRect().bottom - 1,
    'Empty results overlaps current track'
  );
  await act(async () => {
    dispatch({ type: 'pauseplay' });
  });
  assert(pin().querySelector('strong').textContent === 'Paused', 'Paused current track was lost');
  await act(async () => {
    dispatch({
      type: 'catalog-tracks-updated',
      tracks: [{ ...results[0], title: 'Updated from tag editor' }]
    });
  });
  assert(pin().textContent.includes('Updated from tag editor'), 'Pinned metadata did not update');
  passes.push('PASS empty search, pause and catalog metadata refresh preserve the current row');
  await act(async () => {
    dispatch({ type: 'set-list-type', listType: 'playlist' });
  });
  assert(!pin(), 'Current-search row leaked into Playlist');
  await act(async () => {
    dispatch({ type: 'set-list-type', listType: 'files' });
  });
  assert(pin(), 'Current-search row did not return to Tracks');
  await submit('');
  assert(!pin(), 'Clearing search left an extra current-track row');
  passes.push('PASS row is scoped to Tracks and disappears when the search is cleared');
  await submit('other');
  await act(async () => {
    dispatch({
      type: 'select-track',
      track: original[0],
      index: 0,
      queue: original,
      list: 'tracklistActive',
      play: true
    });
  });
  window.trackSearchLayout = () => ({
    tracks: current.tracks.length,
    rows: document.querySelectorAll('.files-list [data-item-index]').length,
    height: document.querySelector('.files-list')?.clientHeight,
    scrollTop: document.querySelector('.files-list')?.scrollTop,
    pinned: !!pin()
  });
  window.showTrackSearchTheme = async (theme) => {
    await act(async () => {
      root.render(<Fixture theme={theme} />);
    });
    await wait();
    await wait();
    assert(
      document.querySelector('.files-list')?.textContent.includes('Search match 1'),
      'Search results were not rendered beneath the pinned row'
    );
  };
  return passes;
})();

window.checkCompactTrackSearch = async (width, theme, docked) => {
  await act(async () => {
    root.render(<Fixture key={width + theme + docked} compact theme={theme} docked={docked} />);
  });
  await wait();
  await submit('other');
  const pinned = pin();
  assert(pinned, 'Compact search lost the playing track');
  const card = pinned.querySelector('.item').getBoundingClientRect();
  const details = pinned.querySelector('.track-details').getBoundingClientRect();
  const menu = pinned.querySelector('.item-menu').getBoundingClientRect();
  const values = [...pinned.querySelectorAll('.track-core .track-field-value')];
  assert(
    details.width > width * 0.65,
    'Compact pinned metadata is squeezed into the playback-control column at ' + width + 'px'
  );
  assert(
    details.left >= card.left && details.right <= menu.left + 1 && menu.right <= card.right + 1,
    'Compact pinned metadata and menu overlap at ' + width + 'px'
  );
  assert(
    values.length === 3 && values.every((value) => value.getBoundingClientRect().width > 25),
    'Compact pinned fields are unreadable at ' + width + 'px'
  );
  assert(
    values.every((value) => value.parentElement.title.includes(value.textContent)),
    'Compact pinned metadata has no full-text hover'
  );
  assert(
    pinned.querySelector('.track-details').title.includes(original[0].title),
    'Compact pinned row lost its full-track hover'
  );
  assert(
    current.active === original[0].track_id && current.playbackRequest === 7 && !current.pause,
    'Compact search interrupted playback'
  );
  assert(
    current.tracks.length === results.length,
    'Compact pinned track was inserted into search results'
  );
  const before = pinned.getBoundingClientRect().top;
  document.querySelector('.files-list').scrollTop = 500;
  await wait();
  assert(
    Math.abs(pin().getBoundingClientRect().top - before) < 1,
    'Compact playing track scrolled away with search results'
  );
  await act(async () => dispatch({ type: 'pauseplay' }));
  assert(
    pin().querySelector('strong').textContent === 'Paused',
    'Compact pinned row lost its paused indication'
  );
  return (
    'PASS Compact pinned search track at ' +
    width +
    'px in ' +
    theme +
    (docked ? ' docked' : ' detached')
  );
};
