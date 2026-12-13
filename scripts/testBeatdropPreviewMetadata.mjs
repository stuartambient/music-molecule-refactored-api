import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
const require = createRequire(import.meta.url);
const {
  createMetadataPublisher,
  createMetadataServer
} = require('../src/main/beatdropPreviewMetadata.cjs');
const address = () => `\\\\.\\pipe\\mm-preview-test-${randomUUID()}`;
async function until(check) {
  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (check()) return;
    await wait(10);
  }
  throw new Error('Metadata did not arrive');
}

test('preview connects after playback starts, updates immediately, and sends presentation data only', async (t) => {
  const pipe = address(),
    updates = [];
  const publisher = createMetadataPublisher({ enabled: true, address: pipe, retryMs: 15 });
  publisher.update({
    title: 'First track',
    artist: 'First performer',
    status: 'playing',
    audiotrack: 'private/path.flac',
    volume: 1
  });
  await wait(30);
  const server = createMetadataServer({ address: pipe, onUpdate: (value) => updates.push(value) });
  t.after(() => {
    publisher.close();
    server.close();
  });
  await until(() => updates.some((v) => v.title === 'First track'));
  assert.deepEqual(Object.keys(updates.at(-1)).sort(), ['artist', 'status', 'title']);
  publisher.update({ title: 'Second track', artist: '', status: 'paused' });
  await until(() => updates.at(-1).title === 'Second track');
  assert.deepEqual(updates.at(-1), { title: 'Second track', artist: '', status: 'paused' });
  publisher.update({
    title: 'Title updated by tag editor',
    artist: 'Updated performer',
    status: 'playing'
  });
  await until(() => updates.at(-1).title === 'Title updated by tag editor');
  publisher.close();
  await until(() => updates.at(-1).status === 'idle');
  assert.equal(updates.at(-1).title, '');
});

test('long metadata does not repeat endlessly after socket drain', async (t) => {
  const pipe = address(),
    updates = [];
  const server = createMetadataServer({ address: pipe, onUpdate: (value) => updates.push(value) });
  const publisher = createMetadataPublisher({ enabled: true, address: pipe, retryMs: 15 });
  t.after(() => {
    publisher.close();
    server.close();
  });
  publisher.update({ title: '🎵'.repeat(2500), artist: 'Artist', status: 'playing' });
  await until(() => updates.some((v) => v.artist === 'Artist'));
  const count = updates.length;
  await wait(100);
  assert.equal(updates.length, count);
  assert(updates.at(-1).title.length <= 4096);
});
