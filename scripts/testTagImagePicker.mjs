import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { createTagImagePicker } from '../src/main/tagImagePicker.js';

const fixture = () => {
  const dialogs = [], granted = [], sent = [];
  const sender = { isDestroyed: () => false, send: (...args) => sent.push(args) };
  const window = { isDestroyed: () => false };
  const pick = createTagImagePicker({
    dialog: { showOpenDialog: (owner, options) => new Promise((resolve, reject) => dialogs.push({ owner, options, resolve, reject })) },
    windowForSender: () => window,
    grantArtworkAccess: (...args) => granted.push(args)
  });
  return { pick, dialogs, granted, sent, sender, window };
};
const tick = () => Promise.resolve();

test('duplicate requests share one dialog and stage its selected artwork exactly once', async () => {
  const f = fixture();
  const file = path.resolve('album', 'track.flac');
  const first = f.pick(f.sender, file, true);
  const second = f.pick(f.sender, file, true);
  assert.equal(first, second);
  await tick();
  assert.equal(f.dialogs.length, 1);
  assert.equal(f.dialogs[0].options.defaultPath, path.dirname(file));
  f.dialogs[0].resolve({ canceled: false, filePaths: [path.resolve('album', 'front.png')] });
  await Promise.all([first, second]);
  assert.equal(f.granted.length, 1);
  assert.deepEqual(f.sent, [['save-image-folder', path.resolve('album', 'front.png').replaceAll('\\', '/')]]);
});

test('cancel and failure release the guard for a later request', async () => {
  const f = fixture();
  const first = f.pick(f.sender, path.resolve('track.mp3'), true);
  await tick();
  f.dialogs[0].resolve({ canceled: true, filePaths: [] });
  await first;
  assert.equal(f.granted.length, 0);
  assert.deepEqual(f.sent, [['updated-tags', 'update-cancelled']]);
  const second = f.pick(f.sender, path.resolve('track.mp3'), true);
  await tick();
  f.dialogs[1].reject(new Error('Dialog unavailable'));
  await assert.rejects(second, /Dialog unavailable/);
  const third = f.pick(f.sender, path.resolve('track.mp3'), true);
  await tick();
  assert.equal(f.dialogs.length, 3);
  f.dialogs[2].resolve({ canceled: true, filePaths: [] });
  await third;
});

test('different editors remain independent and a closed editor receives no stale selection', async () => {
  const f = fixture();
  const other = { isDestroyed: () => false, send: () => {} };
  const first = f.pick(f.sender, path.resolve('track.mp3'), true);
  const second = f.pick(other, [path.resolve('other', 'track.mp3')], true);
  await tick();
  assert.equal(f.dialogs.length, 2);
  f.window.isDestroyed = () => true;
  for (const dialog of f.dialogs) dialog.resolve({ canceled: false, filePaths: [path.resolve('front.png')] });
  await Promise.all([first, second]);
  assert.equal(f.granted.length, 0);
  assert.equal(f.sent.length, 0);
});
