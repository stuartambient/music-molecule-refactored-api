import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { URL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { test } from 'node:test';
import Database from 'better-sqlite3';
import { migrateCatalog } from '../src/main/catalogMigrations.js';
import { loadLikedTracks, loadCatalogPlaylist } from '../src/main/playlistCatalog.js';

test('liked Playlist loads the whole liked catalog, checks availability and never changes likes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-liked-playlist-'));
  const filename = path.join(root, 'catalog.db');
  const db = new Database(filename);
  try {
    migrateCatalog(db);
    assert.equal((await loadLikedTracks(db)).requestedCount, 0);
    const audio = path.join(root, 'fixture.flac');
    fs.writeFileSync(audio, 'availability-only fixture');
    const insert = db.prepare(
      'INSERT INTO "audio-tracks"(track_id,audiotrack,like,title,birthtime) VALUES (?,?,?,?,?)'
    );
    insert.run('old-liked', audio, 1, 'Older like', 100);
    insert.run('new-liked', audio, 1, 'Newer like', 200);
    insert.run('not-liked', audio, 0, 'Not liked', 900);
    insert.run('unset', audio, null, 'Unset like', 900);
    insert.run('missing-liked', path.join(root, 'missing.flac'), 1, 'Unavailable like', 300);
    const before = db.prepare('SELECT * FROM "audio-tracks" ORDER BY track_id').all();
    const result = await loadLikedTracks(db);
    assert.deepEqual(
      result.tracks.map((track) => track.track_id),
      ['new-liked', 'old-liked']
    );
    assert.equal(result.requestedCount, 3);
    assert.equal(result.unavailableCount, 1);
    assert.equal(result.examples[0].path, path.join(root, 'missing.flac'));
    assert.deepEqual(db.prepare('SELECT * FROM "audio-tracks" ORDER BY track_id').all(), before);
    db.transaction(() => {
      for (let i = 0; i < 1200; i++) insert.run('bulk-' + i, audio, 1, 'Like ' + i, 400 + i);
    })();
    const batchesFromWorker = [];
    const run = (progress = false, kind = 'liked') =>
      new Promise((resolve, reject) => {
        let message;
        const worker = new Worker(new URL('../src/main/loadPlaylistWorker.js', import.meta.url), {
          workerData: { dbPath: filename, kind, data: [m3u], progress }
        });
        worker.on('message', (reply) => {
          if (reply.progress) {
            batchesFromWorker.push(reply.progress);
            return;
          }
          message = reply;
        });
        worker.once('error', reject);
        worker.once('exit', (code) =>
          code || !message ? reject(new Error('Liked worker failed')) : resolve(message)
        );
        worker.postMessage('');
      });
    const batches = [];
    const streamed = await loadLikedTracks(db, (batch) => batches.push(batch));
    assert.ok(batches.length > 1);
    assert.equal(batches[0].checked, 250);
    assert.equal(batches.at(-1).checked, 1203);
    assert.deepEqual(
      batches.flatMap((batch) => batch.tracks),
      streamed.tracks
    );
    const m3u = path.join(root, 'large.m3u');
    fs.writeFileSync(
      m3u,
      Array.from({ length: 610 }, (_, i) =>
        i === 300 ? path.join(root, 'missing.flac') : audio
      ).join('\n')
    );
    const playlistBatches = [];
    const playlist = await loadCatalogPlaylist(db, m3u, (batch) => playlistBatches.push(batch));
    assert.deepEqual(
      playlistBatches.map((batch) => batch.checked),
      [250, 500, 610]
    );
    assert.equal(playlist.tracks.length, 609);
    assert.equal(playlist.unavailableCount, 1);
    assert.deepEqual(
      playlistBatches.flatMap((batch) => batch.tracks),
      playlist.tracks
    );
    const fromWorker = await run();
    assert.equal(
      fromWorker.data.tracks.length,
      1202,
      'Likes must not be limited to a visible catalog page'
    );
    assert.equal(fromWorker.data.requestedCount, 1203);
    assert.equal(
      fromWorker.data.tracks.every((track) => track.like === 1),
      true
    );
    assert.equal(
      db.prepare('SELECT count(*) FROM "audio-tracks" WHERE like=1').pluck().get(),
      1203
    );
    const streamedWorker = await run(true);
    assert.equal(streamedWorker.data.streamed, true);
    assert.deepEqual(streamedWorker.data.tracks, []);
    assert.equal(batchesFromWorker.flatMap((batch) => batch.tracks).length, 1202);
    assert.equal(batchesFromWorker.at(-1).checked, 1203);
    batchesFromWorker.length = 0;
    const m3uWorker = await run(true, 'm3u');
    assert.equal(m3uWorker.data.streamed, true);
    assert.equal(m3uWorker.data.unavailableCount, 1);
    assert.equal(batchesFromWorker.flatMap((batch) => batch.tracks).length, 609);
    assert.deepEqual(
      batchesFromWorker.map((batch) => batch.checked),
      [250, 500, 610]
    );
    db.pragma('user_version = 999');
    assert.match((await run()).error, /newer Music Molecule/);
  } finally {
    db.close();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-liked-playlist-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
