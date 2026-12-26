import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { migrateCatalog } from '../src/main/catalogMigrations.js';
import { registerLibrarySearch } from '../src/main/librarySearch.js';
import { readLibraryPage } from '../src/main/libraryPages.js';
import { loadCatalogPlaylist, loadLikedTracks } from '../src/main/playlistCatalog.js';
test('Tracks, liked tracks and saved playlists include the actual additional display metadata', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-list-metadata-'));
  const db = new Database(':memory:');
  try {
    migrateCatalog(db);
    registerLibrarySearch(db);
    const file = path.join(dir, 'fixture.flac');
    fs.writeFileSync(file, 'availability-only fixture');
    const row = {
      track_id: 'one',
      audiotrack: file.replaceAll('\\', '/'),
      like: 1,
      performers: 'Performer',
      title: 'Title',
      album: 'Album',
      duration: 123000,
      year: 2024,
      genres: 'Ambient',
      audioBitrate: 1411,
      audioSampleRate: 96000,
      codecs: 'FLAC',
      albumArtists: 'Ensemble',
      composers: 'Composer',
      conductor: 'Conductor',
      publisher: 'Label',
      track: 3,
      trackCount: 12,
      disc: 1,
      discCount: 2,
      beatsPerMinute: 90
    };
    const columns = Object.keys(row);
    db.prepare(
      `INSERT INTO "audio-tracks" (${columns.map((c) => '"' + c + '"').join(',')},lyrics,pictures) VALUES (${columns.map((c) => '@' + c).join(',')},'large lyrics excluded','large artwork excluded')`
    ).run(row);
    const m3u = path.join(dir, 'playlist.m3u');
    fs.writeFileSync(m3u, file + '\n' + file);
    const page = readLibraryPage(db, { kind: 'tracks' }).items;
    const liked = (await loadLikedTracks(db)).tracks;
    const playlist = (await loadCatalogPlaylist(db, m3u)).tracks;
    for (const tracks of [page, liked, playlist])
      for (const track of tracks) {
        for (const [field, value] of Object.entries(row))
          assert.equal(track[field], value, field + ' was lost while loading list data');
        assert.equal(track.lyrics, undefined);
        assert.equal(track.pictures, undefined);
      }
    assert.equal(playlist.length, 2);
  } finally {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
