export function refreshTrackMetadata(state, rows) {
  const updated = new Map(rows.map((row) => [row.track_id, row]));
  const merge = (track) => {
    const row = track && updated.get(track.track_id);
    return row && row.audiotrack === track.audiotrack ? { ...track, ...row } : track;
  };
  const next = { ...state };
  for (const key of ['tracks', 'playlistTracks', 'playlistInOrder', 'playbackQueue'])
    if (Array.isArray(state[key])) next[key] = state[key].map(merge);
  const track = merge(state.playbackTrack);
  if (track && track !== state.playbackTrack)
    Object.assign(next, {
      playbackTrack: track,
      artist: track.performers || 'not available',
      title: track.title || track.audiotrack,
      album: track.album || 'not available',
      isLiked: track.like === 1,
      artworkRevision: (state.artworkRevision || 0) + 1
    });
  return next;
}
