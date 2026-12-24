import { getPlaybackPosition } from './playbackState.js';
import { selectedTrackIndex } from './listSelection.js';
export function shuffledPlaylistOrder(length, random = Math.random) {
  const order = Array.from({ length }, (_, index) => index);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (length > 1 && order.every((value, index) => value === index))
    [order[0], order[1]] = [order[1], order[0]];
  return order;
}
export function movedPlaylistOrder(length, from, target, after = false) {
  if (![from, target].every((index) => Number.isInteger(index) && index >= 0 && index < length))
    return null;
  const order = Array.from({ length }, (_, index) => index);
  order.splice(from, 1);
  let insertion = target + (after ? 1 : 0);
  if (from < insertion) insertion--;
  order.splice(insertion, 0, from);
  return order;
}
export function applyPlaylistOrder(state, action) {
  const previous = state.playlistTracks,
    order = action.order;
  if (
    state.playlistLoading ||
    (action.expectedPlaylist && action.expectedPlaylist !== previous) ||
    !Array.isArray(order) ||
    order.length !== previous.length ||
    new Set(order).size !== order.length ||
    !order.every((index) => Number.isInteger(index) && index >= 0 && index < previous.length)
  )
    return state;
  if (order.every((value, index) => value === index)) return state;
  const playlistTracks = order.map((index) => previous[index]);
  const remembered = selectedTrackIndex(state, 'playlistActive', previous);
  let next = {
    ...state,
    playlistTracks,
    playlistInOrder: playlistTracks,
    playlistShuffle: action.type === 'playlist-shuffle',
    listSelections:
      remembered < 0
        ? state.listSelections
        : {
            ...state.listSelections,
            playlistActive: {
              ...state.listSelections.playlistActive,
              index: order.indexOf(remembered)
            }
          }
  };
  if (state.activeList === 'playlistActive' && state.playbackTrack) {
    const before = getPlaybackPosition(state, previous);
    if (before >= 0) {
      const index = order.indexOf(before);
      next = {
        ...next,
        newtrack: index,
        playbackQueue: playlistTracks,
        nextTrack: playlistTracks[index + 1]?.track_id || '',
        prevTrack: playlistTracks[index - 1]?.track_id || ''
      };
    }
  }
  return next;
}
