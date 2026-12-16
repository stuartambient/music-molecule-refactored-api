// Keep the playback snapshot separate from database search pages and their cursor indexes.
export function getSearchPlaybackTrack(state, term) {
  const track = state.playbackTrack;
  if (
    !term.trim() ||
    state.activeList !== 'tracklistActive' ||
    !track?.track_id ||
    track.track_id !== state.active ||
    state.tracks.some((row) => row.track_id === track.track_id)
  )
    return null;
  return track;
}
