import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { availableMusicTracks } from './musicAvailability.js';
import { createDroppedMusic } from './droppedMusic.js';

const windowsPath = (file) => /^[a-z]:/i.test(file) || /^(?:\\\\|\/\/)/.test(file);

export function parsePlaylist(text, filename) {
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => (windowsPath(filename) || windowsPath(line.trim()) ? line.trim() : line))
    .filter((line) => line.trim() && !line.trimStart().startsWith('#'))
    .map((line) => {
      const flavor = windowsPath(line) || windowsPath(filename) ? path.win32 : path.posix;
      const file = flavor.resolve(flavor.dirname(filename), line);
      return flavor === path.win32 ? file.replaceAll('\\', '/') : file;
    });
}

export function serializePlaylist(tracks, platform = process.platform) {
  return tracks
    .map(({ audiotrack }) => {
      if (typeof audiotrack !== 'string' || /[\r\n]/.test(audiotrack))
        throw new Error('This filename cannot be represented as an M3U entry.');
      return platform === 'win32' ? audiotrack.replaceAll('/', '\\') : audiotrack;
    })
    .join('\n');
}

export async function loadCatalogPlaylist(db, filename, onProgress) {
  const entries = parsePlaylist(await fs.readFile(filename, 'utf8'), filename);
  return loadInBatches(entries, (batch) => loadPlaylistEntries(db, batch), onProgress);
}

async function loadPlaylistEntries(db, entries) {
  if (!entries.length) return availableMusicTracks([]);
  // Keep the existing batched lookup rather than querying once for every track.
  const placeholders = entries.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT track_id, like, audiotrack, performers, title, album
    FROM "audio-tracks" WHERE audiotrack IN (${placeholders})`
    )
    .all(...entries);
  const key = (file) =>
    process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
  const byPath = new Map(rows.map((track) => [key(track.audiotrack), track]));
  const outsideCatalog = [...new Set(entries.filter((entry) => !byPath.has(key(entry))))];
  const external = await createDroppedMusic({ getCatalog: () => db }).prepare(outsideCatalog);
  for (const track of external.tracks) byPath.set(key(track.audiotrack), track);
  const failures = new Map(external.examples.map((entry) => [key(entry.path), entry.message]));
  // Reconstruct from original entries so both order and repeated occurrences survive.
  const missing = entries
    .filter((entry) => !byPath.has(key(entry)))
    .map((entry) => ({
      path: entry,
      reason: 'unavailable-playlist-file',
      message:
        failures.get(key(entry)) ||
        'This playlist file could not be read as a supported audio file.'
    }));
  const result = await availableMusicTracks(
    entries.map((entry) => byPath.get(key(entry))).filter(Boolean),
    {
      requestedCount: entries.length
    }
  );
  return {
    ...result,
    unavailableCount: result.unavailableCount + missing.length,
    examples: [...result.examples, ...missing].slice(0, 5)
  };
}

export async function loadLikedTracks(db, onProgress) {
  const tracks = db
    .prepare(
      `SELECT track_id, like, audiotrack, performers, title, album
    FROM "audio-tracks" WHERE "like" = 1
    ORDER BY birthtime DESC, track_id DESC, rowid DESC`
    )
    .all();
  return loadInBatches(tracks, (batch) => availableMusicTracks(batch), onProgress);
}

// Each batch is fully checked before publication; order and M3U repeats survive.
async function loadInBatches(entries, load, onProgress) {
  const result = {
    tracks: [],
    requestedCount: entries.length,
    unavailableCount: 0,
    missingCatalogCount: 0,
    examples: []
  };
  for (let offset = 0; offset < entries.length; offset += 250) {
    const batch = await load(entries.slice(offset, offset + 250));
    result.tracks.push(...batch.tracks);
    result.unavailableCount += batch.unavailableCount;
    result.missingCatalogCount += batch.missingCatalogCount;
    result.examples = [...result.examples, ...batch.examples].slice(0, 5);
    onProgress?.({
      tracks: batch.tracks,
      checked: Math.min(offset + 250, entries.length),
      total: entries.length
    });
  }
  return result;
}
