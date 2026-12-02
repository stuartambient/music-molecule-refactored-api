// Only presentation data crosses IPC; playback remains owned by the existing player.
export function trayPlayback(state) {
  if (!state.active || !state.playbackTrack) return { title: '', artist: '', status: 'idle' };
  const track = state.playbackTrack;
  const file = track.audiotrack?.split(/[\\/]/).pop() || '';
  const title = track.title || file || 'Unknown track';
  const artist = track.performers || '';
  const completed = state.listSelections?.[state.activeList]?.completed;
  return {
    title,
    artist,
    status: state.playbackError
      ? 'error'
      : completed
        ? 'finished'
        : state.pause
          ? 'paused'
          : 'playing'
  };
}

export function trayToolTip(snapshot, name = 'Music Molecule') {
  const clean = (text) =>
    String(text || '')
      .replace(/\p{Cc}/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const title = clean(snapshot?.title);
  if (!title || snapshot?.status === 'idle') return name;
  const status = { paused: 'Paused', finished: 'Finished', error: 'Playback failed' }[
    snapshot.status
  ];
  const detail = [clean(snapshot.artist), title].filter(Boolean).join(' — ');
  const value = `${name}\n${status ? `${status}: ` : ''}${detail}`;
  // Windows tooltip text is limited. Truncate without splitting a surrogate pair.
  let result = '';
  for (const character of value) {
    if (result.length + character.length > 126) return `${result}…`;
    result += character;
  }
  return result;
}
