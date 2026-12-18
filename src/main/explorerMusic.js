import path from 'node:path';
import fileTypes from '../shared/explorerFileTypes.cjs';
const playlistTypes = new Set(fileTypes.playlists.map((extension) => '.' + extension));

export async function prepareExplorerMusic(files, { prepareAudio, readPlaylist }) {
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
  for (const file of files) {
    if (!playlistTypes.has(path.extname(file).toLowerCase())) {
      audio.push(file);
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
