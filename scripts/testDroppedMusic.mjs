import { createAudioTracks } from '../src/main/catalogSchema.js';
import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Worker } from 'node:worker_threads';
import { URL } from 'node:url';
import { serializePlaylist, loadCatalogPlaylist } from '../src/main/playlistCatalog.js';
import { createDroppedMusic } from '../src/main/droppedMusic.js';

test('dropped audio stays temporary, preserves catalog entries and resolves mixed mpv queues', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-drop-catalog-'));
  const databasePath = path.join(root, 'catalog.db');
  const db = new Database(databasePath);
  try {
    db.exec(createAudioTracks);
    const wave = Buffer.alloc(44 + 4800);
    wave.write('RIFF');
    wave.writeUInt32LE(wave.length - 8, 4);
    wave.write('WAVEfmt ', 8);
    wave.writeUInt32LE(16, 16);
    wave.writeUInt16LE(1, 20);
    wave.writeUInt16LE(1, 22);
    wave.writeUInt32LE(48000, 24);
    wave.writeUInt32LE(96000, 28);
    wave.writeUInt16LE(2, 32);
    wave.writeUInt16LE(16, 34);
    wave.write('data', 36);
    wave.writeUInt32LE(4800, 40);
    const external = path.join(root, 'External & #1.wav');
    const catalog = path.join(root, 'Known.wav');
    const bad = path.join(root, 'broken.wav');
    const text = path.join(root, 'notes.txt');
    for (const file of [external, catalog]) fs.writeFileSync(file, wave);
    fs.writeFileSync(bad, 'not audio');
    fs.writeFileSync(text, 'text');
    db.prepare(
      'INSERT INTO "audio-tracks" (track_id,audiotrack,title,performers,album,like) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('known', catalog.replaceAll('\\', '/'), 'Catalog title', 'Artist', 'Album', 1);
    const before = db.prepare('SELECT * FROM "audio-tracks"').all();
    const service = createDroppedMusic({ getCatalog: () => db });
    const result = await service.prepare([
      external,
      catalog,
      text,
      root,
      path.join(root, 'missing.wav'),
      bad
    ]);
    assert.deepEqual(
      result.tracks.map((track) => track.title),
      ['External & #1.wav', 'Catalog title']
    );
    assert.equal(result.tracks[0].temporary, true);
    assert.equal(service.isTemporary(result.tracks[0].track_id), true);
    assert.equal(service.isTemporary('known'), false);
    assert.equal(service.isTemporary('unknown'), false);
    assert.equal(result.tracks[1].temporary, undefined);
    assert.equal(result.tracks[1].like, 1);
    assert.equal(result.skippedCount, 4);
    assert.equal(result.examples.length, 4);
    assert.deepEqual(db.prepare('SELECT * FROM "audio-tracks"').all(), before);
    const repeated = await service.prepare([external, external]);
    assert.deepEqual(
      repeated.tracks.map((track) => track.track_id),
      [result.tracks[0].track_id, result.tracks[0].track_id]
    );
    const resolved = service.resolve(['known', result.tracks[0].track_id, 'known']);
    assert.deepEqual(
      resolved.map((track) => track.track_id),
      ['known', result.tracks[0].track_id, 'known']
    );
    assert.equal(resolved[1].audiotrack, external);
    const saved = path.join(root, 'saved.m3u');
    fs.writeFileSync(
      saved,
      serializePlaylist([
        result.tracks[0],
        result.tracks[1],
        result.tracks[0],
        { audiotrack: path.join(root, 'missing.wav') },
        { audiotrack: bad }
      ])
    );
    const reopened = await loadCatalogPlaylist(db, saved);
    assert.equal(reopened.requestedCount, 5);
    assert.equal(reopened.unavailableCount, 2);
    assert.equal(reopened.missingCatalogCount, 0);
    assert.deepEqual(
      reopened.tracks.map((track) => track.title),
      ['External & #1.wav', 'Catalog title', 'External & #1.wav']
    );
    assert.equal(reopened.tracks[1].like, 1);
    assert.equal(reopened.tracks[0].track_id, reopened.tracks[2].track_id);
    const worker = new Worker(new URL('../src/main/loadPlaylistWorker.js', import.meta.url), {
      workerData: { dbPath: databasePath, data: [saved] }
    });
    const fromWorker = await new Promise((resolve, reject) => {
      let response;
      worker.once('message', (message) => {
        response = message;
      });
      worker.once('error', reject);
      worker.once('exit', (code) =>
        code || !response ? reject(new Error(`Playlist worker exit ${code}`)) : resolve(response)
      );
      worker.postMessage('');
    });
    assert.equal(fromWorker.error, undefined);
    const freshSession = createDroppedMusic({ getCatalog: () => db });
    const adopted = freshSession.adopt(fromWorker.data.tracks);
    const queue = freshSession.resolve(adopted.map((track) => track.track_id));
    assert.deepEqual(
      queue.map((track) => track.title || track.track_id),
      ['External & #1.wav', 'known', 'External & #1.wav']
    );
    assert.equal(adopted[0].track_id, adopted[2].track_id);
    assert.notEqual(adopted[0].track_id, fromWorker.data.tracks[0].track_id);
    assert.deepEqual(db.prepare('SELECT * FROM "audio-tracks"').all(), before);
    assert.throws(() => service.resolve(['dropped:forged']), /no longer available/);
    assert.throws(
      () => createDroppedMusic({ getCatalog: () => db }).resolve([result.tracks[0].track_id]),
      /no longer available/
    );
  } finally {
    db.close();
    assert.equal(path.dirname(root), os.tmpdir());
    assert.ok(path.basename(root).startsWith('music-drop-catalog-'));
    fs.rmSync(root, { recursive: true, force: true });
  }
});
