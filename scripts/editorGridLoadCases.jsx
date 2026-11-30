/* global document, window, requestAnimationFrame */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioProvider } from '../src/renderer/src/components/table/AudioProvider';
import AGGrid from '../src/renderer/src/components/table/AGGrid';
import { EditorThemeContext } from '../src/renderer/src/editorThemeContext';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const listeners = new Map(),
  receipts = [];
window.tagEditApi = {
  on: (name, callback) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(callback);
    return () => listeners.get(name).delete(callback);
  },
  childReady: () => {},
  tagDataLoaded: (id) => receipts.push(id),
  getPreferencesSync: async () => ({}),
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
  throw new Error(message);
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
    audiotrack: `F:/Music/${i}.flac`,
    performers: 'Fixture Artist',
    title: `Title ${i}`,
    album: 'Fixture Album'
  }));
  await emit('send-to-child', { listType: 'root-tracks', requestId: 'large-root', results: rows });
  await waitFor(
    () => receipts.includes('large-root'),
    'Real AG Grid did not acknowledge applied root rows'
  );
  assert(
    document.querySelectorAll('.ag-row').length > 0,
    'Grid acknowledged before any rows were displayed'
  );
  await emit('reset-table');
  assert(receipts.length === 1, 'Reset acknowledged another root');
  await emit('send-to-child', { listType: 'root-tracks', requestId: 'empty-root', results: [] });
  await waitFor(() => receipts.includes('empty-root'), 'Empty root never completed');
  await act(async () => root.unmount());
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Grid leaked event listeners'
  );
  return [
    'PASS real AG Grid acknowledges 1,500 applied/displayed rows and empty roots; resets do not acknowledge loads'
  ];
})();
