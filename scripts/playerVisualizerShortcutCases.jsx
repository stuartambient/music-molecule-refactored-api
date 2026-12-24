/* global window, document, setTimeout, requestAnimationFrame */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import Extras from '../src/renderer/src/components/Extras';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw Error(message);
};
const root = createRoot(document.getElementById('root'));
const base = {
  player: true,
  library: false,
  minimalmode: false,
  home: false,
  mainTheme: 'basic',
  volume: 0.5,
  seeking: false
};
let dispatches = 0;
async function render(patch = {}) {
  const state = { ...base, ...patch };
  document.documentElement.className = state.mainTheme;
  await act(async () => {
    root.render(
      <MainAudioContext.Provider value={{ state, dispatch: () => dispatches++ }}>
        <div className="audio-player" style={{ display: 'block', width: 300 }}>
          <Extras handlePlayerControls={() => dispatches++} />
        </div>
      </MainAudioContext.Provider>
    );
  });
}
async function waitFor(check) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
  throw Error('Timed out waiting for shortcut response');
}
window.runShortcutCases = async () => {
  const results = [];
  for (const mainTheme of [
    'basic',
    'theme-1',
    'theme-2',
    'theme-3',
    'theme-4',
    'theme-5',
    'theme-6'
  ]) {
    await render({ mainTheme });
    const button = document.querySelector('button[aria-label="Open Butterchurn visualizer"]');
    assert(button?.title === 'Open Butterchurn visualizer', 'Shortcut or tooltip missing');
    assert(
      document.querySelector('#miniplayer').nextElementSibling.contains(button),
      'Shortcut is not immediately after Compact'
    );
    const row = document.querySelector('.extras');
    assert(row.scrollWidth <= row.clientWidth + 1, 'Player action row overflows at 300px');
    assert(button.getBoundingClientRect().width >= 20, 'Shortcut click target too small');
  }
  results.push('PASS shortcut order, tooltip, theme rendering and 300px player layout');
  await render();
  const button = document.querySelector('.butterchurn-button');
  await act(async () => {
    button.click();
  });
  await waitFor(() => !button.disabled);
  let stats = await window.testApi.stats();
  assert(
    stats.opens === 1 && stats.windows === 1,
    'Shortcut did not launch the coordinated visualizer'
  );
  await act(async () => {
    button.click();
  });
  await waitFor(() => !button.disabled);
  stats = await window.testApi.stats();
  assert(
    stats.opens === 1 && stats.windows === 1,
    'Second click did not close instead of reopening'
  );
  assert(button.getAttribute('aria-pressed') === 'false', 'Toggle state remained open');
  assert(dispatches === 0, 'Shortcut changed player or playback state');
  results.push(
    'PASS real preload IPC toggles one visualizer open and closed without player actions'
  );
  await window.testApi.failNext();
  await act(async () => {
    button.click();
  });
  await waitFor(() => document.querySelector('dialog[open]'));
  assert(
    document.querySelector('dialog h2').textContent === 'Butterchurn could not open',
    'Launch failure is not explained'
  );
  await act(async () => {
    document.querySelector('.info-dialog-close').click();
  });
  assert(!document.querySelector('dialog[open]'), 'Error dialog did not close');
  for (const patch of [
    { library: true },
    { minimalmode: true },
    { home: true },
    { player: false }
  ]) {
    await render(patch);
    assert(
      !document.querySelector('.butterchurn-button'),
      'Shortcut shown outside regular player-only mode'
    );
  }
  results.push('PASS error recovery and player-only visibility');
  return results;
};
window.showShortcutPreview = async (patch) => {
  await render(patch);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
};
