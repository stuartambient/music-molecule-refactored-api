import path from 'node:path';
import fs from 'node:fs/promises';
import process from 'node:process';
import fileTypes from '../shared/explorerFileTypes.cjs';
const playlistTypes = new Set(fileTypes.playlists.map((extension) => '.' + extension));

const audioTypes = new Set(fileTypes.audio.map((extension) => '.' + extension));
const names = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const pathKey = (file) =>
  process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);

// Use directory entries to avoid following child junctions/symlinks or opening non-audio files.
export async function* walkExplorerSelection(selections) {
  const visited = new Set(),
    emitted = new Set();
  async function* directory(folder) {
    const key = pathKey(folder);
    if (visited.has(key)) return;
    visited.add(key);
    let entries;
    try {
      entries = await fs.readdir(folder, { withFileTypes: true });
    } catch (error) {
      yield { path: folder, message: `Could not read folder: ${error.message}` };
      return;
    }
    entries.sort(
      (a, b) => names.compare(a.name, b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
    );
    for (const entry of entries) {
      const file = path.join(folder, entry.name);
      if (entry.isSymbolicLink()) {
        yield {
          path: file,
          message: 'Linked files and subfolders are skipped during folder playback.'
        };
      } else if (entry.isDirectory()) yield* directory(file);
      else if (
        entry.isFile() &&
        audioTypes.has(path.extname(file).toLowerCase()) &&
        !emitted.has(pathKey(file))
      ) {
        emitted.add(pathKey(file));
        yield { file };
      }
    }
  }
  for (const file of selections) {
    try {
      const info = await fs.stat(file);
      if (info.isDirectory()) {
        yield* directory(file);
        continue;
      }
      if (!info.isFile()) {
        yield { path: file, message: 'This selection is not a regular file or folder.' };
        continue;
      }
      const key = pathKey(file);
      if (!emitted.has(key)) {
        emitted.add(key);
        yield { file };
      }
    } catch (error) {
      yield { path: file, message: `Could not read selection: ${error.message}` };
    }
  }
}

export async function prepareExplorerMusic(
  files,
  { prepareAudio, readPlaylist, expandFolders = false }
) {
  const result = { tracks: [], skippedCount: 0, examples: [] };
  let audio = [];
  const append = (part) => {
    result.tracks.push(...part.tracks);
    result.skippedCount +=
      part.skippedCount ?? (part.unavailableCount || 0) + (part.missingCatalogCount || 0);
    result.examples = [...result.examples, ...part.examples].slice(0, 10);
  };
  const flush = async () => {
    if (audio.length) {
      append(await prepareAudio(audio));
      audio = [];
    }
  };
  const inputs = expandFolders ? walkExplorerSelection(files) : files.map((file) => ({ file }));
  for await (const input of inputs) {
    if (!input.file) {
      result.skippedCount++;
      if (result.examples.length < 10) result.examples.push(input);
      continue;
    }
    const file = input.file;
    if (!playlistTypes.has(path.extname(file).toLowerCase())) {
      audio.push(file);
      if (audio.length >= 250) await flush();
      continue;
    }
    await flush();
    try {
      append(await readPlaylist(file));
    } catch (error) {
      result.skippedCount++;
      result.examples.push({ path: file, message: error.message });
    }
  }
  await flush();
  result.examples = result.examples.slice(0, 10);
  return result;
}
