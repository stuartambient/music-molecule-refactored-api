import { validListBrowse } from './listBrowsing.js';
// Lists is a view of the existing player, never another playback owner.
export const companionActions = new Set([
  'list-browse',
  'select-track',
  'select-album',
  'stop-album-track',
  'set-list-type',
  'list-scroll-option',
  'tracks-pagenumber',
  'albums-pagenumber',
  'reset-tracks',
  'reset-albums',
  'sort-tracks',
  'set-next-track',
  'set-prev-track',
  'load-playlist',
  'load-liked-playlist',
  'playlist-clear',
  'playlist-loading',
  'playlist-shuffle',
  'playlist-reorder',
  'tracks-shuffle',
  'shuffle-reset',
  'track-to-playlist',
  'remove-track',
  'drop-tracks',
  'music-notice',
  'music-notice-result',
  'dismiss-music-notice',
  'reset-flash-div',
  'toggle-playlist-gapless',
  'retry-track',
  'advance-track',
  'reset'
]);
export function validCompanionAction(value) {
  return (
    value &&
    Object.getPrototypeOf(value) === Object.prototype &&
    companionActions.has(value.type) &&
    (value.type !== 'list-browse' || validListBrowse(value.field, value.value)) &&
    !Object.hasOwn(value, 'playbackSnapshot') &&
    !Object.hasOwn(value, 'audioRef')
  );
}
export function listStatePatch(state, previous = {}) {
  const patch = {};
  for (const [key, value] of Object.entries(state)) {
    if (
      ['audioRef', 'cover', 'covers'].includes(key) ||
      typeof value === 'function' ||
      value === undefined
    )
      continue;
    if (value !== previous[key]) patch[key] = value;
  }
  return patch;
}
export function samePlaylistEntries(a, b) {
  return (
    Array.isArray(a) &&
    Array.isArray(b) &&
    a.length === b.length &&
    a.every(
      (track, index) =>
        track.track_id === b[index].track_id && track.audiotrack === b[index].audiotrack
    )
  );
}
export const compactListsStartingSize = Object.freeze({ width: 440, height: 500 });
// Following is deliberately independent of monitor edges. A docked pair keeps
// its side, dimensions and aligned top edges, even when dragged off-screen.
export function anchoredCompanionBounds(owner, size, side = 'right') {
  return {
    x: side === 'left' ? owner.x - size.width : owner.x + owner.width,
    y: owner.y,
    width: size.width,
    height: size.height
  };
}
export function insideWorkAreas(rect, areas) {
  if (
    !rect ||
    ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0
  )
    return false;
  let uncovered = [rect];
  for (const area of areas) {
    uncovered = uncovered.flatMap((piece) => {
      const left = Math.max(piece.x, area.x),
        top = Math.max(piece.y, area.y);
      const right = Math.min(piece.x + piece.width, area.x + area.width),
        bottom = Math.min(piece.y + piece.height, area.y + area.height);
      if (right <= left || bottom <= top) return [piece];
      return [
        { x: piece.x, y: piece.y, width: piece.width, height: top - piece.y },
        { x: piece.x, y: bottom, width: piece.width, height: piece.y + piece.height - bottom },
        { x: piece.x, y: top, width: left - piece.x, height: bottom - top },
        { x: right, y: top, width: piece.x + piece.width - right, height: bottom - top }
      ].filter((part) => part.width > 0 && part.height > 0);
    });
    if (!uncovered.length) return true;
  }
  return false;
}
// Screen fitting runs only for the initial opening or an explicit Dock command.
// Each actual window must be visible; gaps between displays do not count as space.
export function planCompanionDock(owner, size, areas) {
  const search = (dimensions) => {
    for (const side of ['right', 'left']) {
      const bounds = anchoredCompanionBounds(owner, dimensions, side);
      if (insideWorkAreas(owner, areas) && insideWorkAreas(bounds, areas))
        return { owner, bounds, side, cost: 0 };
    }
    const xs = new Set([owner.x]),
      ys = new Set([owner.y]);
    for (const area of areas) {
      for (const x of [
        area.x,
        area.x + area.width - owner.width,
        area.x + dimensions.width,
        area.x + area.width - owner.width - dimensions.width,
        area.x - owner.width,
        area.x + area.width
      ])
        xs.add(x);
      for (const y of [
        area.y,
        area.y + area.height - owner.height,
        area.y + area.height - dimensions.height
      ])
        ys.add(y);
    }
    let best;
    for (const side of ['right', 'left'])
      for (const x of xs)
        for (const y of ys) {
          const next = { ...owner, x, y },
            bounds = anchoredCompanionBounds(next, dimensions, side);
          const cost = (x - owner.x) ** 2 + (y - owner.y) ** 2;
          if (
            (!best || cost < best.cost) &&
            insideWorkAreas(next, areas) &&
            insideWorkAreas(bounds, areas)
          )
            best = { owner: next, bounds, side, cost };
        }
    return best;
  };
  const full = search(size);
  if (full) return full;
  // Small work areas can need a smaller panel, but never shrink it while moving.
  let fitted;
  for (const area of areas) {
    const width = Math.min(size.width, area.width - owner.width),
      height = Math.min(size.height, area.height);
    if (width < 290 || height < 240) continue;
    const next = search({ width, height });
    if (next && (!fitted || next.cost < fitted.cost)) fitted = next;
  }
  return fitted || { owner, bounds: anchoredCompanionBounds(owner, size), side: 'right', cost: 0 };
}

export function restoreDetachedBounds(bounds, area) {
  const width = Math.min(bounds.width, area.width),
    height = Math.min(bounds.height, area.height);
  return {
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
    width,
    height
  };
}
