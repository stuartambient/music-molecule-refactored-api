import { getPlaybackQueue, getPlaybackPosition } from './playbackState.js';

export function trayCommandAction(state, command, previousVolume = 1) {
  if (command.request !== (state.playbackRequest || 0) || command.trackId !== (state.active || ''))
    return null;
  if (command.operation === 'volume' || command.operation === 'mute') {
    const volume =
      command.operation === 'volume' ? command.value : state.volume > 0 ? 0 : previousVolume;
    return Number.isFinite(volume) && volume >= 0 && volume <= 1
      ? { type: 'set-volume', volume }
      : null;
  }
  if (!state.active || !state.playbackTrack) return null;
  if (command.operation === 'toggle-like')
    return state.playbackTrack.temporary ? null : { type: 'toggle-like', trackId: state.active };
  if (command.operation === 'stop') return { type: 'reset', pause: true };
  if (command.operation === 'previous' || command.operation === 'next')
    return { type: 'advance-track', direction: command.operation === 'next' ? 1 : -1 };
  if (command.operation === 'toggle-play') {
    if (state.listSelections?.[state.activeList]?.completed || state.audioRef?.current?.ended) {
      const queue = getPlaybackQueue(state);
      return {
        type: 'select-track',
        track: state.playbackTrack,
        list: state.activeList,
        index: getPlaybackPosition(state, queue),
        queue,
        play: true,
        albumPath: state.playbackAlbumPath
      };
    }
    return { type: 'pauseplay' };
  }
  return null;
}
