// Covers owns the batch it loaded, even after playback advances to appended music.
export function getCoverPlaybackAlbum(state) {
  if (!state.coverPlaybackAlbum) return '';
  const originalTracks = new Set(state.coverPlaybackTrackIds || []);
  return state.playlistTracks?.some((track) => originalTracks.has(track.track_id))
    ? state.coverPlaybackAlbum
    : '';
}
