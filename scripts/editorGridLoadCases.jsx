/* global document, window, requestAnimationFrame */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioProvider } from '../src/renderer/src/components/table/AudioProvider';
import AGGrid from '../src/renderer/src/components/table/AGGrid';
import { EditorThemeContext } from '../src/renderer/src/editorThemeContext';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const listeners = new Map(),
  receipts = [];
const loadingPaints = [];
let resolvePreferences;
const columnPreferences = new Promise((resolve) => { resolvePreferences = resolve; });

window.tagEditApi = {
  on: (name, callback) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(callback);
    return () => listeners.get(name).delete(callback);
  },
  childReady: () => {},
  tagDataLoaded: (id) => receipts.push(id),
  tagLoadStarted: (id) => loadingPaints.push(id),
  getPreferencesSync: () => columnPreferences,
  getPreferences: async () => ({}),
  savePreferences: async () => {},
  getPendingTagSaves: async () => []
};
const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const emit = (channel, data) =>
  act(async () => {
    for (const callback of listeners.get(channel) || []) callback(data);
  });
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const waitFor = async (predicate, message) => {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (predicate()) return;
    await act(async () => {
      await frame();
    });
  }
  throw new Error(typeof message === 'function' ? message() : message);
};
window.editorGridLoadTests = (async () => {
  const host = document.body.appendChild(document.createElement('div'));
  host.style.cssText = 'height:650px;width:1000px;display:flex;flex-direction:column';
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <EditorThemeContext.Provider value={{ theme: 'basic' }}>
        <AudioProvider>
          <AGGrid />
        </AudioProvider>
      </EditorThemeContext.Provider>
    )
  );
  const rows = Array.from({ length: 1500 }, (_, i) => ({
    track_id: `fixture-${i}`,
    audiotrack: `F:/Music/${String(1499 - i).padStart(4, '0')}.flac`,
    created_datetime: '2026-12-06 12:00:00',
    performers: 'Fixture Artist',
    title: `Title ${i}`,
    album: 'Fixture Album'
  }));
  await emit('send-to-child', { listType: 'root-tracks', root: 'F:/Music', requestId: 'large-root', loading: true, count: 1500 });
  await waitFor(() => document.querySelector('.table-loading-root')?.textContent === 'F:/Music',
    'Loading overlay did not name the requested root');
  assert(document.querySelector('.table-loading-detail')?.textContent === 'Loading tracks…',
    'Overlay should show only the loading message without the count');
  assert(document.querySelector('.root-grid-summary')?.textContent.includes('1,500 tracks'),
    'Persistent line did not show the count before the full rows arrived');
  await waitFor(() => loadingPaints.includes('large-root'), 'Editor did not acknowledge the loading message paint');
  assert(!receipts.includes('large-root'), 'Painting a loading message incorrectly acknowledged the final rows');
  await emit('send-to-child', { listType: 'root-tracks', root: 'F:/Music', requestId: 'large-root', results: rows });
  await waitFor(() => document.querySelector('.root-grid-summary')?.textContent.includes('1,500 tracks'),
    'Persistent line did not show the exact returned row count');

  assert(!receipts.includes('large-root'), 'Do not acknowledge a root before restoring and applying its sort');
  assert(document.querySelector('.root-load-pending'), 'Root rows should stay covered while preferences load');
  for (const row of document.querySelectorAll('.ag-row'))
    assert(getComputedStyle(row).visibility === 'hidden', 'Unsorted root rows were exposed');

  await act(async () => resolvePreferences({ grids: { tagEdit: { columns: [
    { colId: 'created_datetime', sort: 'desc', sortIndex: 0 },
    { colId: 'audiotrack', width: 420 }
  ] } } }));
  assert(document.querySelector('.table-loading-detail')?.textContent === 'Loading tracks…',
    'Overlay changed into a count or flashing stage label');
  await waitFor(
    () => receipts.includes('large-root'),
    'Real AG Grid did not acknowledge applied root rows'
  );
  assert(
    document.querySelectorAll('.ag-row').length > 0,
    'Grid acknowledged before any rows were displayed'
  );
  const firstPath = () => document.querySelector('.ag-row[row-index="0"] [col-id="audiotrack"]')?.textContent;
  const pathHeader = () => document.querySelector('.ag-header-cell[col-id="audiotrack"]');
  await waitFor(() => firstPath() === 'F:/Music/0000.flac', 'Root did not start in audiotrack order');
  assert(pathHeader()?.getAttribute('aria-sort') === 'ascending', 'Audiotrack sort indicator missing');
  assert(!document.querySelector('.root-load-pending'), 'Sorted root was not revealed');
  const summary = () => document.querySelector('.root-grid-summary')?.textContent || '';
  assert(summary().includes('F:/Music') && summary().includes('1,500 tracks loaded'),
    'Root name and exact count did not remain visible after loading');
  assert(getComputedStyle(document.querySelector('.ag-row')).visibility !== 'hidden', 'Ready rows stayed hidden');

  await act(async () => pathHeader().querySelector('.ag-header-cell-label').click());
  await waitFor(() => firstPath() === 'F:/Music/1499.flac', 'User cannot change root sorting afterward');
  await emit('reset-table');
  assert(receipts.length === 1, 'Reset acknowledged another root');
  assert(!document.querySelector('.root-grid-summary'), 'Clearing the editor left a stale root count');
  await emit('send-to-child', { listType: 'root-tracks', root: 'F:/Empty', requestId: 'empty-root', results: [] });
  await waitFor(() => receipts.includes('empty-root'), 'Empty root never completed');
  assert(summary().includes('F:/Empty') && summary().includes('0 tracks loaded'),
    'An empty root did not retain its own completed count');
  const small = [rows[3], rows[1]];
  let observing = true;
  const exposed = [];
  const observe = () => {
    if (!observing) return;
    const cell = document.querySelector('.ag-row[row-index="0"] [col-id="audiotrack"]');
    if (cell && getComputedStyle(cell.closest('.ag-row')).visibility !== 'hidden')
      exposed.push(cell.textContent);
    requestAnimationFrame(observe);
  };
  requestAnimationFrame(observe);
  await emit('send-to-child', { listType: 'root-tracks', requestId: 'second-root', results: small });
  await waitFor(() => receipts.includes('second-root') && firstPath() === rows[3].audiotrack,
    () => 'Reused root: first=' + firstPath() + ', expected=' + rows[3].audiotrack + ', sort=' + pathHeader()?.getAttribute('aria-sort'));
  observing = false;
  assert(exposed.every((value) => value === rows[3].audiotrack), 'Root replacement exposed its intermediate sort');
  await act(async () => pathHeader().querySelector('.ag-header-cell-label').click());
  await waitFor(() => firstPath() === rows[1].audiotrack, 'Manual descending sort did not apply');
  await emit('send-to-child', { listType: 'album-tracks', results: small });
  await waitFor(() => firstPath() === rows[1].audiotrack, 'An album load unexpectedly changed the user sort');
  assert(!document.querySelector('.root-grid-summary'), 'An album load kept the previous root summary');
  const directRows = [rows[2], rows[0]];
  const directExposed = [];
  let directObserving = true;
  const observeDirect = () => {
    if (!directObserving) return;
    const cell = document.querySelector('.ag-row[row-index="0"] [col-id="audiotrack"]');
    if (cell && getComputedStyle(cell.closest('.ag-row')).visibility !== 'hidden')
      directExposed.push(cell.textContent);
    requestAnimationFrame(observeDirect);
  };
  requestAnimationFrame(observeDirect);
  await emit('send-to-child', { listType: 'root-tracks', requestId: 'direct-root', results: directRows });
  await waitFor(() => receipts.includes('direct-root') && !document.querySelector('.root-load-pending'),
    'Populated root replacement did not finish');
  directObserving = false;
  assert(firstPath() === rows[2].audiotrack, 'Populated root did not appear sorted');
  assert(directExposed.every((value) => value === rows[2].audiotrack),
    'Switching populated roots exposed an intermediate order');
  await emit('send-to-child', { listType: 'root-tracks', root: 'I:/music', requestId: 'superseded', results: rows });
  await emit('send-to-child', { listType: 'root-tracks', root: 'L:/music', requestId: 'replacement', loading: true, count: 2 });
  await waitFor(() => loadingPaints.includes('replacement'), 'Replacement progress was not painted');
  await emit('send-to-child', { listType: 'root-tracks', root: 'I:/music', requestId: 'superseded', loadError: 'Old request failed' });
  assert(!document.querySelector('.table-loading-error'), 'An old root failure replaced the current progress');
  await emit('send-to-child', { listType: 'root-tracks', root: 'L:/music', requestId: 'replacement', results: directRows });
  await waitFor(() => document.querySelector('.table-loading-root')?.textContent === 'L:/music' &&
    document.querySelector('.root-grid-summary')?.textContent.includes('2 tracks'),
    'Replacement root did not get its own name and count');
  await waitFor(() => receipts.includes('replacement'), 'Replacement root never completed');
  assert(!receipts.includes('superseded'), 'Superseded preparation was acknowledged');
  assert(summary().includes('L:/music') && summary().includes('2 tracks loaded'),
    'The completed summary did not follow the latest root');
  assert(firstPath() === rows[2].audiotrack, 'Superseded rows replaced the final root');

  await act(async () => root.unmount());
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Grid leaked event listeners'
  );
  return [
    'Completed root/count remains visible, updates on root switches, and clears for other loads',
    'Overlay stays simple while the persistent line retains exact counts and ignores superseded progress',
    'Root rows remain hidden until sorted; replacement exposes no intermediate order',
    'Root sorting overrides saved created time after delayed preference restore',
    'Every new root defaults to Audiotrack ascending; user sorts and other load types remain available',
    'PASS real AG Grid acknowledges 1,500 applied/displayed rows and empty roots; resets do not acknowledge loads'
  ];
})();
