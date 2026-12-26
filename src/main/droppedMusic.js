import path from 'node:path';
import process from 'node:process';
import { randomUUID } from 'node:crypto';
import { parseFile } from 'music-metadata';
import { createMusicAvailabilityCheck } from './musicAvailability.js';
import { droppedAudioExtensions } from '../constant/constants.js';

const extensions = new Set(droppedAudioExtensions);

// Only main-process-created temporary IDs can resolve to non-catalog music.
export function createDroppedMusic({
  getCatalog,
  parse = parseFile,
  check = createMusicAvailabilityCheck
}) {
  const temporary = new Map();
  const byPath = new Map();
  const key = (file) =>
    process.platform === 'win32' ? path.normalize(file).toLowerCase() : path.normalize(file);
  function resolve(ids) {
    const statement = getCatalog().prepare(
      'SELECT track_id, audiotrack FROM "audio-tracks" WHERE track_id = ?'
    );
    return ids.map((id) => {
      const track = temporary.get(id) || statement.get(id);
      if (!track) throw new Error('A playback queue entry is no longer available.');
      return track;
    });
  }
  // Only trusted main-process code calls this for a playlist worker result.
  // Assign session-owned IDs rather than relying on a worker's temporary IDs.
  function adopt(tracks) {
    return tracks.map((track) => {
      if (!track.temporary) return track;
      const fileKey = key(track.audiotrack);
      const id = byPath.get(fileKey) || `dropped:${randomUUID()}`;
      const entry = { ...track, track_id: id };
      byPath.set(fileKey, id);
      temporary.set(id, entry);
      return entry;
    });
  }
  async function prepare(files) {
    const db = getCatalog();
    const statement = db.prepare(
      'SELECT * FROM "audio-tracks" WHERE audiotrack = ?' +
        (process.platform === 'win32' ? ' COLLATE NOCASE' : '')
    );
    const available = check();
    const results = new Array(files.length);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(4, files.length) }, async () => {
        while (next < files.length) {
          const index = next++;
          const file = path.normalize(files[index]);
          try {
            if (!extensions.has(path.extname(file).toLowerCase()))
              throw new Error('Drop audio files, not folders or other file types.');
            const status = await available(file);
            if (!status.available) throw new Error(status.message);
            const catalog =
              statement.get(file) ||
              (process.platform === 'win32' && statement.get(file.replaceAll('\\', '/')));
            if (catalog) {
              results[index] = { track: catalog };
              continue;
            }
            const metadata = await parse(file, { skipCovers: true, duration: false });
            if (
              !metadata.format?.codec &&
              !metadata.format?.sampleRate &&
              !metadata.format?.numberOfChannels
            )
              throw new Error('No readable audio stream was found in this file.');
            const common = metadata.common;
            // Repeated drops reuse the same session ID, while refreshing displayed tags.
            const id = byPath.get(key(file)) || `dropped:${randomUUID()}`;
            const track = {
              track_id: id,
              audiotrack: file,
              temporary: true,
              like: 0,
              title: common.title || path.basename(file),
              performers: common.artist || common.artists?.join('; ') || '',
              album: common.album || '',
              albumArtists: common.albumartist || '',
              composers: common.composer?.join(', ') || '',
              genres: common.genre?.join(', ') || '',
              year: common.year || null,
              duration: Number.isFinite(metadata.format.duration)
                ? metadata.format.duration * 1000
                : null,
              audioBitrate: Number.isFinite(metadata.format.bitrate)
                ? metadata.format.bitrate / 1000
                : null,
              audioSampleRate: metadata.format.sampleRate || null,
              codecs: metadata.format.codec || '',
              track: common.track?.no || null,
              trackCount: common.track?.of || null,
              disc: common.disk?.no || null,
              discCount: common.disk?.of || null,
              beatsPerMinute: common.bpm || null
            };
            byPath.set(key(file), id);
            temporary.set(id, track);
            results[index] = { track };
          } catch (error) {
            results[index] = { path: file, message: error.message };
          }
        }
      })
    );
    const skipped = results.filter((result) => !result.track);
    return {
      tracks: results.flatMap((result) => (result.track ? [result.track] : [])),
      skippedCount: skipped.length,
      examples: skipped.slice(0, 10)
    };
  }
  return { prepare, resolve, adopt, isTemporary: (id) => temporary.has(id) };
}
