import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { createFileDialogs } from '../src/main/fileDialogs.js';

function fixture() {
  const windows = Array.from({ length: 3 }, () =>
    Object.assign(new EventEmitter(), {
      pinned: true,
      closed: false,
      visible: true,
      minimized: false,
      focused: 0,
      isDestroyed() {
        return this.closed;
      },
      isAlwaysOnTop() {
        return this.pinned;
      },
      setAlwaysOnTop(value) {
        this.pinned = value;
        this.emit('always-on-top-changed');
      },
      isVisible() {
        return this.visible;
      },
      isMinimized() {
        return this.minimized;
      },
      show() {
        this.visible = true;
      },
      restore() {
        this.minimized = false;
      },
      moveTop() {},
      focus() {
        this.focused++;
      }
    })
  );
  let preference = true,
    restored = 0;
  const pending = [];
  const queue = (kind) => (owner, options) =>
    new Promise((resolve, reject) => {
      assert(
        windows.every((w) => !w.pinned),
        'The app must not cover its native dialog'
      );
      pending.push({ kind, owner, options, resolve, reject });
    });
  const service = createFileDialogs({
    dialog: { showOpenDialog: queue('open'), showSaveDialog: queue('save') },
    getWindows: () => windows,
    restoreAlwaysOnTop: () => {
      restored++;
      windows.filter((w) => !w.closed).forEach((w) => w.setAlwaysOnTop(preference));
    }
  });
  return {
    service,
    windows,
    pending,
    restored: () => restored,
    preference(value) {
      preference = value;
    }
  };
}

test('open and save dialogs belong to the requester and restore the app stack after cancel/save', async () => {
  for (const method of ['showOpenDialog', 'showSaveDialog']) {
    const f = fixture(),
      owner = f.windows[1],
      options = { title: 'Artwork' };
    const request = f.service[method](owner, options);
    assert.equal(f.pending[0].owner, owner);
    assert.equal(f.pending[0].options, options);
    // A normal presentation refresh cannot raise the app over the open dialog.
    f.windows[0].setAlwaysOnTop(true);
    assert(f.windows.every((w) => !w.pinned));
    const result = { canceled: method === 'showOpenDialog' };
    f.pending[0].resolve(result);
    assert.equal(await request, result);
    assert(f.windows.every((w) => w.pinned));
    assert.equal(f.restored(), 1);
    assert.equal(owner.focused, 2);
    assert(f.windows.every((w) => w.listenerCount('always-on-top-changed') === 0));
  }
});

test('overlapping dialogs keep app topmost suspended until the last dialog closes', async () => {
  const f = fixture();
  const first = f.service.showOpenDialog(f.windows[1], {});
  const second = f.service.showSaveDialog(f.windows[2], {});
  f.pending[0].resolve({ canceled: true });
  await first;
  assert.equal(f.restored(), 0);
  assert(f.windows.every((w) => !w.pinned));
  f.pending[1].resolve({ canceled: true });
  await second;
  assert.equal(f.restored(), 1);
  assert(f.windows.every((w) => w.pinned));
});

test('dialog failure restores current preferences and tolerates an owner closed during selection', async () => {
  const f = fixture();
  const request = f.service.showSaveDialog(f.windows[1], {});
  f.preference(false);
  f.windows[1].closed = true;
  f.pending[0].reject(new Error('Native dialog failed'));
  await assert.rejects(request, /Native dialog failed/);
  assert.equal(f.restored(), 1);
  assert(f.windows.every((w) => !w.pinned));
  assert(f.windows.every((w) => w.listenerCount('always-on-top-changed') === 0));
});

test('a closed requester cannot open an unowned dialog', async () => {
  const f = fixture();
  f.windows[1].closed = true;
  await assert.rejects(f.service.showOpenDialog(f.windows[1], {}), /requesting window has closed/);
  assert.equal(f.pending.length, 0);
  assert.equal(f.restored(), 0);
});
