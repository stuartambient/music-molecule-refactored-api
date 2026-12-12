/* global document, window, requestAnimationFrame, MouseEvent, Event, HTMLInputElement */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import Stats from '../src/renderer/src/components/Stats';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const listeners = new Map();
let artists = [{ performers: 'Old Artist', count: 3 }];
let genres = [{ genre_display: 'Old Genre', count: 3 }];
let albums = [
  { id: 'album', foldername: 'Old Album', fullpath: 'I:/Music/Old Album', rootlocation: 'I:/Music' }
];
let totals = { tracks: 3, albums: 1 };
let categoryLoads = 0;
const trackLoads = [];
let pendingRoot;
let pendingArtists;
let pendingGenres;
window.ipcApi = {
  on: (channel, callback) => {
    if (!listeners.has(channel)) listeners.set(channel, new Set());
    listeners.get(channel).add(callback);
    return () => listeners.get(channel).delete(callback);
  },
  artistsByNumTracks: async () => pendingArtists ? new Promise((resolve, reject) => { pendingArtists.resolve = resolve; pendingArtists.reject = reject; }) : artists,
  genresStat: async () => pendingGenres ? new Promise((resolve, reject) => { pendingGenres.resolve = resolve; pendingGenres.reject = reject; }) : genres,
  totalTracksStat: async () => totals,
  distinctDirectories: async () => ['I:/Music'],
  getAlbumsByRoot: async () =>
    pendingRoot
      ? new Promise((resolve) => {
          pendingRoot.resolve = resolve;
        })
      : albums,
  checkForOpenTable: async () => true,
  clearTable: () => {},
  getTracksByCategory: (request) => {
    categoryLoads++;
    return new Promise((resolve, reject) => trackLoads.push({ request, resolve, reject }));
  }
};
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const settle = () =>
  act(async () => {
    await frame();
    await frame();
  });
const emit = (channel, message) =>
  act(async () => {
    for (const callback of listeners.get(channel) || []) callback(message);
  });
const click = (selector) =>
  act(async () =>
    document.querySelector(selector).dispatchEvent(new MouseEvent('click', { bubbles: true }))
  );
window.statsRefreshTests = (async () => {
  const root = createRoot(
    document.getElementById('root') ||
      document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' }))
  );
  const renderTags = (visible = true) => act(async () =>
    root.render(
      <MainAudioContext.Provider value={{ state: { mainTheme: 'basic' }, dispatch: () => {} }}>
        <div style={{ display: 'grid', gridTemplateColumns: '200px 700px', height: 600 }}>
          <Stats visible={visible} />
        </div>
      </MainAudioContext.Provider>
    )
  );
  await renderTags();
  await settle();
  totals = { tracks: 4, albums: 2 };
  await emit('updated-tags', 'updated-tags');
  await settle();
  assert(
    document.body.textContent.includes('3 tracks'),
    'Tag save unnecessarily refreshed Total Media'
  );
  await emit('catalog-changed', 'files');
  await settle();
  assert(
    document.body.textContent.includes('4 tracks'),
    'Catalog change did not refresh Total Media'
  );
  await click('#topArtists');
  await settle();
  assert(document.querySelector('.stats-category-help')?.textContent.includes('Performers tag'), 'Artists tag explanation missing');
  assert(document.body.textContent.includes('Old Artist'), 'Initial artist missing');
  artists = [{ performers: 'New Artist', count: 4 }];
  await emit('updated-tags', 'update-cancelled');
  await settle();
  assert(document.body.textContent.includes('Old Artist'), 'Cancelled save refreshed Artists');
  await emit('updated-tags', 'updated-tags');
  await settle();
  assert(
    document.body.textContent.includes('New Artist') &&
      !document.body.textContent.includes('Old Artist'),
    'Artists did not reflect saved tags'
  );
  await click('#genres');
  await settle();
  assert(document.querySelector('.stats-category-help')?.textContent.includes('Genres tag'), 'Genres tag explanation missing');
  genres = [{ genre_display: 'New Genre', count: 4 }];
  await emit('updated-tags', 'updated-tags');
  await settle();
  assert(
    document.body.textContent.includes('New Genre') &&
      !document.body.textContent.includes('Old Genre'),
    'Genres did not refresh'
  );
  await click('p.directories-option');
  await settle();
  const help = document.querySelector('.stats-category-help')?.textContent;
  assert(help.includes('independently of tags') && help.includes('Checkbox:') && help.includes('Root name:'), 'Directory controls explanation missing');
  assert(document.querySelector('input[type="checkbox"]').title.includes('Show albums') && document.querySelector('.directory-name').title.includes('tag editor'), 'Directory controls lack distinct hover hints');
  await click('input[type="checkbox"]');
  await settle();
  assert(document.body.textContent.includes('Old Album'), 'Selected root did not load');
  albums = [{ ...albums[0], foldername: 'New Album' }];
  await emit('updated-tags', 'updated-tags');
  await settle();
  assert(document.body.textContent.includes('New Album'), 'Directory albums did not refresh');
  assert(
    document.querySelector('input[type="checkbox"]').checked,
    'Refresh lost the selected directory'
  );
  pendingRoot = {};
  await emit('updated-tags', 'updated-tags');
  await settle();
  await click('input[type="checkbox"]');
  await settle();
  await act(async () => pendingRoot.resolve(albums));
  await settle();
  assert(
    !document.body.textContent.includes('New Album'),
    'Late response restored unchecked directory'
  );
  pendingRoot = null;
  await click('#topArtists');
  await settle();
  artists = [{ performers: 'Scanned Artist', count: 5 }];
  await emit('catalog-changed', 'files');
  await settle();
  assert(
    document.body.textContent.includes('Scanned Artist'),
    'Successful scan did not refresh Artists'
  );
  assert(categoryLoads === 0, 'Refreshing lists reopened or reloaded the tag editor');
  await click('p.directories-option');
  await settle();
  await click('.directory-name');
  await settle();
  assert(document.querySelector('.directory-loading'), 'Directory load has no sliding indicator');
  assert(
    !document.querySelector('.root-highlight'),
    'Root highlighted before the editor applied the rows'
  );
  const firstLoad = trackLoads.at(-1);
  await click('.directory-name');
  await settle();
  const secondLoad = trackLoads.at(-1);
  assert(
    firstLoad.request.requestId !== secondLoad.request.requestId,
    'Repeated clicks did not get separate load IDs'
  );
  await act(async () => firstLoad.resolve({ ok: true }));
  await settle();
  assert(
    document.querySelector('.directory-loading'),
    'Obsolete completion cleared the newer indicator'
  );
  await act(async () => secondLoad.resolve({ ok: true }));
  await settle();
  assert(
    !document.querySelector('.directory-loading') && document.querySelector('.root-highlight'),
    'Completed editor load did not replace indicator with highlighting'
  );
  await click('.directory-name');
  await settle();
  await act(async () => trackLoads.at(-1).reject(new Error('fixture load failure')));
  await settle();
  assert(
    !document.querySelector('.directory-loading') &&
      document.querySelector('.directory-load-error'),
    'Failed load retained spinner or silently highlighted the root'
  );
  await click('.directory-name');
  await settle();
  await emit('window-closed');
  await settle();
  await act(async () => trackLoads.at(-1).resolve({ ok: true }));
  await settle();
  assert(
    !document.querySelector('.directory-loading') && !document.querySelector('.root-highlight'),
    'Editor close retained loading or a late highlight'
  );

  await click('input[type="checkbox"]');
  await settle();
  await renderTags(false);
  await settle();
  assert(window.getComputedStyle(document.querySelector('.stats--nav')).display === 'none', 'Hidden Tags navigation occupies layout');
  assert(window.getComputedStyle(document.querySelector('.stats--results')).display === 'none', 'Hidden Tags results occupy layout');
  await renderTags();
  await settle();
  assert(document.querySelector('#directories').classList.contains('stat-selected'), 'Returning to Tags lost its category');
  assert(document.querySelector('input[type="checkbox"]').checked, 'Returning to Tags lost its checked root');
  assert(document.body.textContent.includes('New Album'), 'Returning to Tags lost its root albums');

  for (const [selector, label] of [['#topArtists', 'artists'], ['#genres', 'genres']]) {
    const pending = {};
    if (label === 'artists') pendingArtists = pending;
    else pendingGenres = pending;
    await click(selector);
    await settle();
    await act(async () => new Promise(resolve => window.setTimeout(resolve, 230)));
    assert(document.querySelector('.search-loading')?.textContent.includes(`Loading ${label}`), `${label} has no loading indicator`);
    assert(document.querySelector('.stats-category-list').getAttribute('aria-busy') === 'true', `${label} is not marked busy`);
    await act(async () => pending.resolve(label === 'artists' ? artists : genres));
    await settle();
    assert(!document.querySelector('.search-loading'), `${label} loading indicator remained after completion`);
    if (label === 'artists') pendingArtists = null;
    else pendingGenres = null;
  }
  pendingGenres = {};
  await emit('updated-tags', 'updated-tags');
  await settle();
  await act(async () => pendingGenres.reject(new Error('Genre query failed')));
  await settle();
  assert(!document.querySelector('.search-loading') && document.querySelector('[role="alert"]')?.textContent.includes('Genre query failed'), 'Failed request left an endless loader or hid its error');
  pendingGenres = null;

  artists = Array.from({length: 200}, (_, index) => ({performers: `Session Artist ${index}`, count: 1}));
  await click('#topArtists');
  await emit('updated-tags', 'updated-tags');
  await settle();
  await act(async () => {
    const input = document.querySelector('input[placeholder="search"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Session');
    input.dispatchEvent(new Event('input', {bubbles: true}));
  });
  await settle();
  await click('input[data-list="artists"]');
  const scroller = document.querySelector('.stats--list');
  await act(async () => { scroller.scrollTop = 800; scroller.dispatchEvent(new Event('scroll')); });
  await settle();
  const position = scroller.scrollTop;
  assert(position > 0, 'Fixture did not scroll');
  await renderTags(false);
  await settle();
  await renderTags();
  await settle();
  assert(document.querySelector('#topArtists').classList.contains('stat-selected'), 'Artist category reset');
  assert(document.querySelector('input[placeholder="search"]').value === 'Session', 'Tags search reset');
  assert(document.querySelector('.list-header-deselect').classList.contains('alert'), 'Artist selection reset');
  assert(Math.abs(scroller.scrollTop - position) < 2, 'Tags scroll position reset');
  assert(categoryLoads === trackLoads.length, 'Returning to Tags reloaded the editor');

  await act(async () => root.unmount());
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Unmount leaked listeners'
  );
  return [
    'PASS Artists and Genres show delayed loading feedback and clear it on completion or failure',
    'PASS Tags category, checked roots, search, multi-selection and scroll survive hiding and returning',
    'PASS root loading waits for editor completion, ignores obsolete replies, supports retry, and clears on failure or close',
    'PASS tag saves refresh Artists, Genres and directory albums; only catalog changes refresh Total Media',
    'PASS directory selection survives refresh, late unchecked-root responses are ignored',
    'PASS cancelled saves do not refresh, successful scans do, and refresh never reloads the editor'
  ];
})();
