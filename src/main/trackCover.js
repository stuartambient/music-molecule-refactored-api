import path from 'node:path';
import { File } from 'node-taglib-sharp';

export async function getEmbeddedTrackArtwork(
  track,
  { openFile = (file) => File.createFromPath(file) } = {}
) {
  let file;
  try {
    file = await openFile(track);
    const data = file.tag.pictures?.[0]?.data;
    return data ? Uint8Array.from(data) : 0;
  } finally {
    file?.dispose();
  }
}

export async function getTrackCover(
  track,
  { getRoot, searchCover, openFile = (file) => File.createFromPath(file) }
) {
  const directory = path.dirname(track);
  const roots = getRoot(directory);
  const embedded = await getEmbeddedTrackArtwork(track, { openFile });
  if (embedded) return embedded;

  const folderCover = await searchCover(directory);
  if (folderCover) return folderCover;
  if (roots.length > 0) {
    const cover = await searchCover(roots);
    if (cover) return cover;
  }
  return 0;
}
