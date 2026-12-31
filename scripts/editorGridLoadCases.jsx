/* global Event, HTMLInputElement, document, window, requestAnimationFrame, getComputedStyle */
import { act } from 'react';
import { getGridApi } from 'ag-grid-community';
import { createRoot } from 'react-dom/client';
import { useAudio } from '../src/renderer/src/components/table/audioContext.js';
import { AudioProvider } from '../src/renderer/src/components/table/AudioProvider';
import AGGrid from '../src/renderer/src/components/table/AGGrid';
import { EditorThemeContext } from '../src/renderer/src/editorThemeContext';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const listeners = new Map(),
  receipts = [];
const loadingPaints = [];
const savedColumnPreferences = [];
let previewContext;
export function PreviewProbe() { previewContext = useAudio(); return null; }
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
  savePreferences: async (preferences) => { savedColumnPreferences.push(JSON.parse(JSON.stringify(preferences))); },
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
          <PreviewProbe />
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
    { colId: 'playing', pinned: null, width: 20 },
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

  // Exercise the actual grid model, not a mocked transaction API.
  const api = getGridApi(document.querySelector('[grid-id]').getAttribute('grid-id'));
  assert(api, 'Could not find the real grid API');
  assert(api.getColumn('playing').getPinned() === 'left', 'Older saved layout unpinned preview controls');
  const previewCell = () => document.querySelector('.ag-pinned-left-cols-container .ag-cell[col-id="playing"]');
  assert(previewCell()?.querySelector('.playButton'), 'Preview buttons are not in the fixed columns');
  assert(api.getColumn('playing').getActualWidth() >= 56, 'Old narrow preview width was not clamped to a usable minimum');
  assert(api.getColumn('playing').getColDef().resizable === true, 'Preview column cannot be widened');
  const previewX = previewCell().getBoundingClientRect().left;
  await act(async () => api.ensureColumnVisible('genres'));
  await frame();
  assert(previewCell()?.getBoundingClientRect().left === previewX, 'Horizontal scrolling moved preview controls');
  assert(api.getColumn('playing').getColDef().lockPinned === true, 'Preview pin can be removed through the UI');

  const catalogRows = [
    { track_id: 'blank', audiotrack: 'F:/Music/a.flac', album: '', title: 'First' },
    { track_id: 'b', audiotrack: 'F:/Music/b.flac', album: 'B album', title: 'Second' },
    { track_id: 'z', audiotrack: 'F:/Music/z.flac', album: 'Z album', title: 'Last' }
  ];
  await emit('send-to-child', { listType: 'root-tracks', root: 'F:/Music', requestId: 'sync-root',
    selection: { listType: 'root-tracks', value: 'F:/Music' }, results: catalogRows });
  await waitFor(() => receipts.includes('sync-root'), 'Sync fixture did not load');
  await act(async () => api.applyColumnState({ state: [{ colId: 'album', sort: 'asc' }], defaultState: { sort: null } }));
  const ids = () => { const result = []; api.forEachNodeAfterFilterAndSort((node) => result.push(node.id)); return result.join(','); };
  assert(ids() === 'blank,b,z', 'Initial album sort is incorrect');
  await act(async () => api.getRowNode('blank').setDataValue('album', 'Dinner with the Baxters'));
  const saved = { ...catalogRows[0], album: 'Dinner with the Baxters', title: 'Verified from DB' };
  window.tagEditApi.updateTags = async () => {
    for (const callback of listeners.get('updated-tags') || []) callback({
      passed: [{ track_id: 'blank' }], res: { files: [saved] }
    });
  };
  await act(async () => document.querySelector('#save-all').click());
  await waitFor(() => api.getRowNode('blank').data.title === 'Verified from DB', 'Save did not replace row with database result');
  assert(ids() === 'blank,b,z', 'Saved album jumped to its alphabetical position: ' + ids());
  await act(async () => api.applyColumnState({ state: [{ colId: 'album', sort: 'desc' }] }));
  assert(ids() === 'z,blank,b', 'Explicit descending sort did not release frozen positions');
  await act(async () => api.applyColumnState({ state: [{ colId: 'album', sort: 'asc' }] }));
  assert(ids() === 'b,blank,z', 'Explicit ascending sort did not place saved album correctly');
  await act(async () => api.applyColumnState({ state: [{ colId: 'audiotrack', sort: 'asc' }], defaultState: { sort: null } }));
  await emit('catalog-rows-changed', { rows: [], removedPaths: ['F:/Music/b.flac'], platform: 'win32' });
  assert(ids() === 'blank,z', 'Removed album tracks remained in the editor');
  await emit('catalog-rows-changed', { rows: [catalogRows[1]], removedPaths: [], platform: 'win32' });
  assert(ids() === 'blank,b,z', 'Restored track appended instead of following Audiotrack ascending');
  await act(async () => api.applyColumnState({ state: [{ colId: 'album', sort: 'asc' }], defaultState: { sort: null } }));


  await act(async () => api.getRowNode('blank').setDataValue('album', 'My unsaved album'));
  const scanRow = { ...saved, album: 'External album', title: 'Scanned title' };
  const incoming = { track_id: 'new', audiotrack: 'F:/Music/new.flac', album: 'A new album' };
  await emit('catalog-rows-changed', { rows: [scanRow, incoming,
    { track_id: 'other', audiotrack: 'F:/MusicSibling/outside.flac' }],
    removedPaths: ['F:/Music/z.flac'], platform: 'win32' });
  assert(api.getRowNode('blank').data.album === 'My unsaved album', 'Scan overwrote an unsaved edit');
  assert(api.getRowNode('blank').data.title === 'Scanned title', 'Unedited field did not receive database value');
  assert(ids() === 'new,b,blank', 'Scan additions did not follow the album sort or moved existing edited rows: ' + ids());
  assert(!api.getRowNode('other') && !api.getRowNode('z'), 'Scan membership/deletion was incorrect');
  assert(document.querySelector('.root-grid-summary').textContent.includes('3 tracks loaded'), 'Count did not follow scan changes');
  await act(async () => document.querySelector('#undo-last').click());
  await waitFor(() => api.getRowNode('blank').data.album === 'External album', 'Undo did not restore latest catalog value');

  await act(async () => api.getRowNode('blank').setDataValue('title', 'Keep this other edit'));
  await act(async () => api.getRowNode('b').setDataValue('title', 'Discard deleted track edit'));
  await act(async () => api.startEditingCell({ rowIndex: api.getRowNode('b').rowIndex, colKey: 'album' }));
  await emit('catalog-rows-changed', { rows: [], removedPaths: ['F:/Music/b.flac'], platform: 'win32' });
  await waitFor(() => !api.getRowNode('b'), 'Scan removal kept a row with unfinished edits');
  assert(api.getEditingCells().length === 0, 'Removed file retained an active cell editor');
  assert(api.getRowNode('blank').data.title === 'Keep this other edit', 'Scan discarded an unrelated edit');
  assert(!document.body.textContent.includes('Catalog changes are waiting'), 'Removed row left a pending-edits notice');
  await act(async () => document.querySelector('#undo-last').click());
  await waitFor(() => api.getRowNode('blank').data.title === 'Scanned title', 'Undo still targeted a removed track');

  await act(async () => api.startEditingCell({ rowIndex: api.getRowNode('blank').rowIndex, colKey: 'album' }));
  await emit('catalog-rows-changed', { rows: [{ ...scanRow, title: 'After active edit' }], removedPaths: [], platform: 'win32' });
  assert(api.getRowNode('blank').data.title === 'Scanned title', 'Scan interrupted an active cell editor');
  await act(async () => api.stopEditing(true));
  await waitFor(() => api.getRowNode('blank').data.title === 'After active edit', 'Deferred scan did not apply when editing stopped');

  const genreRow = { track_id: 'genre', audiotrack: 'F:/Music/genre.flac', genres: 'Rock', title: 'Original' };
  await emit('send-to-child', { listType: 'genre-tracks', selection: { listType: 'genre-tracks', value: 'Rock' }, results: [genreRow] });
  await waitFor(() => api.getRowNode('genre'), 'Genre fixture did not load');
  await act(async () => api.getRowNode('genre').setDataValue('title', 'My genre edit'));
  await emit('catalog-rows-changed', { rows: [{ ...genreRow, genres: 'Jazz', title: 'First scan' }], removedPaths: [], platform: 'win32' });
  assert(api.getRowNode('genre').data.title === 'My genre edit', 'Category change overwrote unfinished title');
  const lastSaved = { ...genreRow, genres: 'Rock', title: 'Final saved DB value' };
  window.tagEditApi.updateTags = async () => {
    for (const callback of listeners.get('updated-tags') || []) callback({
      passed: [{ track_id: 'genre' }], res: { files: [lastSaved] }
    });
  };
  await act(async () => document.querySelector('#save-all').click());
  await waitFor(() => api.getRowNode('genre')?.data.title === 'Final saved DB value', 'A deferred scan replaced a later successful save');
  assert(api.getRowNode('genre').data.genres === 'Rock', 'A stale deferred category removed the newly saved row');

  await act(async () => api.getRowNode('genre').setDataValue('title', 'Discard this draft after rebuild'));
  await act(async () => api.getRowNode('genre').setDataValue('album', 'Undo this album'));
  await act(async () => document.querySelector('#undo-last').click());
  await emit('updated-tags', { status: 'success', operation: 'rebuild',
    passed: [{ track_id: 'genre' }], outcomes: [{ track_id: 'genre', success: true, operation: 'rebuild' }],
    res: { files: [{ ...lastSaved, title: null, album: null }] } });
  assert(api.getRowNode('genre').data.title === null && !document.querySelector('#save-all').classList.contains('active'),
    'A rebuilt row retained its old draft');
  await act(async () => document.querySelector('#redo-last').click());
  assert(api.getRowNode('genre').data.album === null, 'Redo restored metadata discarded by a confirmed rebuild');

  const formatRows = ['mp3', 'flac', 'm4a', 'ogg', 'opus', 'wav', 'ape'].map((ext) => ({
    track_id: ext, audiotrack: `F:/Music/format.${ext}`, title: 'Format fixture', album: 'Album'
  }));
  formatRows.push({ track_id: 'bad-opus', audiotrack: 'F:/Music/bad.opus', error: 'Track Error' });
  formatRows.push({ track_id: 'bad-mp3', audiotrack: 'F:/Music/bad.mp3', error: 'MPEG audio header not found' });
  await emit('send-to-child', { listType: 'album-tracks', results: formatRows });
  await waitFor(() => api.getRowNode('m4a'), 'Format fixture did not load');
  for (const ext of ['mp3', 'flac', 'm4a', 'ogg', 'opus', 'ape'])
    assert(api.getColumn('title').isCellEditable(api.getRowNode(ext)), `Grid unexpectedly blocks ${ext}`);
  for (const ext of ['wav', 'bad-opus'])
    for (const col of ['title', 'encoder', 'encodedBy', 'performersRole'])
      assert(!api.getColumn(col).isCellEditable(api.getRowNode(ext)), `Explicit ${col} column bypasses ${ext} restriction`);
  assert(document.body.textContent.includes('Experimental tag editing: APE, M4A, Ogg, OPUS.'), 'Grid does not identify experimental formats');
  assert(document.body.textContent.includes('Read-only formats: WAV.'), 'Grid does not identify unsupported formats');

  await act(async () => api.getRowNode('mp3').setDataValue('title', 'Keep unfinished title'));
  const readErrorRow = { ...formatRows[0], error: 'MPEG audio header not found' };
  await emit('updated-tags', { status: 'failed', passed: [],
    failed: [{ track_id: 'mp3', error: readErrorRow.error }],
    outcomes: [{ track_id: 'mp3', success: false, catalog: { status: 'error_recorded' } }],
    res: { files: [readErrorRow] } });
  assert(api.getRowNode('mp3').data.error === readErrorRow.error &&
    api.getRowNode('mp3').data.title === 'Keep unfinished title' &&
    !api.getColumn('title').isCellEditable(api.getRowNode('mp3')),
    'Failed save did not immediately mark/lock the grid row while retaining its draft');
  await emit('updated-tags', { status: 'success', operation: 'repair',
    passed: [{ track_id: 'mp3' }], failed: [],
    outcomes: [{ track_id: 'mp3', success: true, operation: 'repair' }],
    res: { files: [{ ...formatRows[0], error: null }] } });
  assert(api.getRowNode('mp3').data.error === null &&
    api.getRowNode('mp3').data.title === 'Keep unfinished title' &&
    api.getColumn('title').isCellEditable(api.getRowNode('mp3')),
    'Repair did not clear the grid error/unlock the row, or lost the unfinished draft');

  // Start the independent path-copy check with a clean selection; the recovery
  // case above intentionally leaves an unsaved draft in the grid.
  await emit('send-to-child', { listType: 'album-tracks',
    results: formatRows.map(row => ({ ...row, title: 'Format fixture' })) });
  await waitFor(() => !document.querySelector('#save-all').classList.contains('active'),
    'Fresh path-copy fixture retained the previous recovery draft');

  for (const ext of ['mp3', 'wav', 'bad-opus'])
    assert(api.getColumn('audiotrack').isCellEditable(api.getRowNode(ext)),
      'Audiotrack text cannot be selected/copied for ' + ext);
  const pathRow = api.getRowNode('mp3');
  const originalPath = pathRow.data.audiotrack;
  await act(async () => {
    api.ensureIndexVisible(pathRow.rowIndex);
    api.ensureColumnVisible('audiotrack');
    api.startEditingCell({ rowIndex: pathRow.rowIndex, colKey: 'audiotrack' });
  });
  const pathEditor = document.querySelector('.ag-cell-inline-editing input');
  assert(pathEditor?.value === originalPath, 'Audiotrack did not open its original path in a text editor');
  pathEditor.setSelectionRange(0, 8);
  assert(pathEditor.selectionEnd === 8, 'Cannot select part of the Audiotrack path');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(pathEditor, 'Changed path');
    pathEditor.dispatchEvent(new Event('input', { bubbles: true }));
    api.stopEditing();
  });
  assert(pathRow.data.audiotrack === originalPath, 'Audiotrack accepted a path change');
  assert(!document.querySelector('#save-all').classList.contains('active'), 'Path text selection queued a tag save');

  let rebuildRequests = 0;
  window.tagEditApi.rebuildTrackTags = async (id) => { assert(id === 'bad-mp3', 'Rebuild targeted the wrong row'); rebuildRequests++; return { cancelled: true }; };
  await act(async () => { api.setColumnsVisible(['error'], true); api.ensureColumnVisible('error'); api.ensureIndexVisible(api.getRowNode('bad-mp3').rowIndex); });
  await waitFor(() => document.querySelector('.tag-rebuild-button'), 'AG Grid Track Error does not offer rebuilding');
  await act(async () => document.querySelector('.tag-rebuild-button--last-resort').click());
  assert(rebuildRequests === 1 && api.getRowNode('bad-mp3').data.error, 'Cancelled grid rebuild changed the row');
  let repairRequests = 0;
  window.tagEditApi.repairTrackTags = async (id) => { assert(id === 'bad-mp3', 'Repair targeted the wrong row'); repairRequests++; return { cancelled: true }; };
  await act(async () => document.querySelector('.tag-rebuild-button--repair').click());
  assert(repairRequests === 1 && api.getRowNode('bad-mp3').data.error, 'Cancelled grid repair changed the row');


  const previewStops = [], previewLoads = [];
  window.tagEditApi.getPreferences = async () => ({ playbackBackend: 'mpv' });
  window.tagEditApi.editorPreviewLoad = async (value) => { previewLoads.push(value); return { ok: true }; };
  window.tagEditApi.editorPreviewControl = async () => ({ ok: true });
  window.tagEditApi.editorPreviewStop = async (id) => { previewStops.push(id); return { ok: true }; };
  const audition = api.getRowNode('mp3').data;
  await act(async () => previewContext.playTrack(audition.audiotrack));
  assert(previewContext.currentTrack === audition.audiotrack && previewContext.isPlaying, 'Audition fixture did not start');
  await emit('catalog-rows-changed', { rows: [], removedPaths: ['F:/Music/format.ape'], platform: 'win32' });
  assert(previewContext.currentTrack === audition.audiotrack && previewStops.length === 0, 'Deleting a different row interrupted audition');
  await act(async () => api.getRowNode('mp3').setDataValue('title', 'Unfinished edit'));
  await emit('catalog-rows-changed', { rows: [], removedPaths: [audition.audiotrack], platform: 'win32' });
  assert(!api.getRowNode('mp3'), 'Dirty removed row was retained');
  assert(!previewContext.currentTrack && !previewContext.isPlaying && previewStops.includes(previewLoads[0].sessionId),
    'Scan removal failed to stop audition and discard the removed track edits');
  assert(!document.querySelector('#save-all').classList.contains('active'), 'Removed audition edits are still queued for Save All');

  const beforeMove = savedColumnPreferences.length;
  await act(async () => api.moveColumns(['album'], 3));
  assert(savedColumnPreferences.length > beforeMove, 'Moving a column did not save preferences');
  const savedColumns = savedColumnPreferences.at(-1).grids.tagEdit.columns;
  const expectedOrder = api.getColumnState().map((column) => column.colId);
  assert(savedColumns.map((column) => column.colId).join(',') === expectedOrder.join(','), 'Saved column order does not match the editor');
  await act(async () => root.render(null));
  window.tagEditApi.getPreferencesSync = async () => ({ grids: { tagEdit: { columns: savedColumns } } });
  await act(async () => root.render(
    <EditorThemeContext.Provider value={{ theme: 'basic' }}>
      <AudioProvider><PreviewProbe /><AGGrid /></AudioProvider>
    </EditorThemeContext.Provider>
  ));
  await waitFor(() => {
    const grid = document.querySelector('[grid-id]');
    const restored = grid && getGridApi(grid.getAttribute('grid-id'));
    return restored?.getColumnState().map((column) => column.colId).join(',') === expectedOrder.join(',');
  }, 'Reopening the editor did not restore the moved column order');

  await act(async () => root.unmount());
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Grid leaked event listeners'
  );
  return [
    'PASS moving a column persists its final position immediately and restores the order after editor reopen',
    'PASS scan deletion stops audition immediately, including dirty rows; unrelated removals preserve playback',
    'PASS Save All keeps verified database rows in place until explicit sorting',
    'PASS scans update/add/remove matching rows, retain unfinished edits, and rebase Undo to current catalog values',
    'PASS file removals discard only their own unfinished edits; unrelated active cell updates defer safely',
    'Completed root/count remains visible, updates on root switches, and clears for other loads',
    'Overlay stays simple while the persistent line retains exact counts and ignores superseded progress',
    'Root rows remain hidden until sorted; replacement exposes no intermediate order',
    'Root sorting overrides saved created time after delayed preference restore',
    'Every new root defaults to Audiotrack ascending; user sorts and other load types remain available',
    'PASS real AG Grid acknowledges 1,500 applied/displayed rows and empty roots; resets do not acknowledge loads'
  ];
})();
