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
const restoredOrder = (ranks) => ranks.map((_, index) => index).sort((a, b) => ranks[a] - ranks[b]);
export function applyPlaylistOrder(state, action) {
  const previous = state.playlistTracks;
  const restoring = action.type === 'playlist-shuffle' && state.playlistShuffle;
  const ranks = state.playlistShuffleRanks;
  const order =
    restoring && ranks?.length === previous.length ? restoredOrder(ranks) : action.order;
  if (
    state.playlistLoading ||
    (action.expectedPlaylist && action.expectedPlaylist !== previous) ||
    !Array.isArray(order) ||
    order.length !== previous.length ||
    new Set(order).size !== order.length ||
    !order.every((index) => Number.isInteger(index) && index >= 0 && index < previous.length)
  )
    return state;
  const shuffled = action.type === 'playlist-shuffle' && !restoring;
  // An unchanged permutation still has to turn off shuffle (e.g. one surviving row).
  if (order.every((value, index) => value === index) && action.type === 'playlist-reorder')
    return state;
  const playlistTracks = order.map((index) => previous[index]);
  const remembered = selectedTrackIndex(state, 'playlistActive', previous);
  let next = {
    ...state,
    playlistTracks,
    playlistInOrder: shuffled ? previous : playlistTracks,
    playlistShuffle: shuffled,
    // Ranks identify occurrences, so repeated copies of a track restore separately.
    playlistShuffleRanks: shuffled ? order : null,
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

// Keep the remembered order aligned with ordinary additions, removals and metadata
// refreshes. Newly appended rows follow the original rows when shuffle is turned off.
export function reconcilePlaylistShuffle(previous, next, action) {
  if (next === previous || ['playlist-shuffle', 'playlist-reorder'].includes(action.type))
    return next;
  const replacing =
    action.type === 'play-this-album' ||
    action.type === 'load-liked-playlist' ||
    (action.type === 'load-playlist' && action.replacePlayback !== false);
  if (!next.playlistShuffle || replacing || !next.playlistTracks?.length) {
    return next.playlistShuffleRanks ||
      (replacing && next.playlistShuffle) ||
      (!next.playlistTracks?.length && next.playlistShuffle)
      ? {
          ...next,
          playlistShuffle: false,
          playlistShuffleRanks: null,
          playlistInOrder: next.playlistTracks
        }
      : next;
  }
  if (next.playlistTracks === previous.playlistTracks || !previous.playlistShuffleRanks)
    return next;
  const key = (track) => JSON.stringify([track.track_id, track.audiotrack]);
  const occurrences = new Map();
  previous.playlistTracks.forEach((track, index) => {
    const id = key(track);
    if (!occurrences.has(id)) occurrences.set(id, { ranks: [], used: 0 });
    occurrences.get(id).ranks.push(previous.playlistShuffleRanks[index]);
  });
  let appended = previous.playlistShuffleRanks.reduce((max, rank) => Math.max(max, rank), -1) + 1;
  const ranks = next.playlistTracks.map((track) => {
    const entry = occurrences.get(key(track));
    return entry && entry.used < entry.ranks.length ? entry.ranks[entry.used++] : appended++;
  });
  return {
    ...next,
    playlistShuffleRanks: ranks,
    playlistInOrder: restoredOrder(ranks).map((index) => next.playlistTracks[index])
  };
}
