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
export function companionBounds(owner, size, area) {
  const right = owner.x + owner.width;
  const rightRoom = Math.max(0, area.x + area.width - right),
    leftRoom = Math.max(0, owner.x - area.x);
  let onRight = rightRoom >= size.width;
  if (!onRight && leftRoom < size.width) onRight = rightRoom >= leftRoom;
  const width = Math.min(size.width, onRight ? rightRoom : leftRoom);
  const height = Math.min(size.height, area.height);
  return {
    x: onRight ? right : owner.x - width,
    y: Math.min(Math.max(owner.y, area.y), area.y + area.height - height),
    width,
    height
  };
}
// Dock returns to the starting size. Shift the pair only when the player's
// current position leaves too little room on either side of this monitor.
export function ownerBoundsForDock(owner, size, area) {
  const required = Math.min(size.width, area.width - owner.width);
  if (required < 290) return owner;
  const right = area.x + area.width - owner.x - owner.width,
    left = owner.x - area.x;
  if (right >= required || left >= required) return owner;
  const xRight = area.x + area.width - owner.width - required,
    xLeft = area.x + required;
  return { ...owner, x: Math.abs(owner.x - xRight) <= Math.abs(owner.x - xLeft) ? xRight : xLeft };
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
