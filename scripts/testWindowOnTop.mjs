import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyWindowAlwaysOnTop } from '../src/main/windowOnTop.js';

function fixture({ visible = true, minimized = false } = {}) {
  return {
    calls: [], raises: 0, visible, minimized,
    setAlwaysOnTop(...args) { this.calls.push(args); },
    isVisible() { return this.visible; },
    isMinimized() { return this.minimized; },
    moveTop() { this.raises++; }
  };
}
test('Windows selects the topmost level that does not restack below the taskbar', () => {
  const window = fixture();
  applyWindowAlwaysOnTop(window, true, 'win32');
  assert.deepEqual(window.calls, [[true, 'pop-up-menu']]);
  assert.equal(window.raises, 1);
  applyWindowAlwaysOnTop(window, false, 'win32');
  assert.deepEqual(window.calls.at(-1), [false, 'normal']);
  assert.equal(window.raises, 1, 'Disabling must not raise the window');
});
test('applying a saved pin to hidden or minimized windows does not show or restore them', () => {
  for (const state of [{ visible: false }, { minimized: true }]) {
    const window = fixture(state);
    applyWindowAlwaysOnTop(window, true, 'win32');
    assert.deepEqual(window.calls, [[true, 'pop-up-menu']]);
    assert.equal(window.raises, 0);
  }
});
test('other platforms keep their normal floating level without a Windows stacking workaround', () => {
  for (const platform of ['darwin', 'linux']) {
    const window = fixture();
    applyWindowAlwaysOnTop(window, true, platform);
    assert.deepEqual(window.calls, [[true, 'floating']]);
    assert.equal(window.raises, 0);
  }
});
