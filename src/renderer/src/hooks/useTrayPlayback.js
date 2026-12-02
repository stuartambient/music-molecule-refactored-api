import { useEffect, useRef } from 'react';
import { trayPlayback } from '../../../shared/trayPlayback.js';
import { getAdjacentTrack } from '../utility/playbackState.js';
import { trayCommandAction } from '../utility/trayCommands.js';

export default function useTrayPlayback(state, dispatch) {
  const current = useRef(state);
  current.current = state;
  const previousVolume = useRef(1);
  if (state.volume > 0) previousVolume.current = state.volume;
  const { title, artist, status } = trayPlayback(state);
  const request = state.playbackRequest || 0;
  const trackId = state.active || '';
  const volume = Number.isFinite(state.volume) ? state.volume : 1;
  const queueState = {
    ...state,
    tracks: state.tracks || [],
    playlistTracks: state.playlistTracks || []
  };
  const canPrevious = !!getAdjacentTrack(queueState, -1);
  const canNext =
    !!getAdjacentTrack(queueState, 1) ||
    (!!state.active && state.activeList === 'tracklistActive' && !!state.tracksHasMore);
  const theme = state.mainTheme || 'basic';
  const keepOpen = state.trayPopupKeepOpen === true;
  const canLike = !!state.active && !!state.playbackTrack && !state.playbackTrack.temporary;
  const isLiked = canLike && !!state.isLiked;
  useEffect(() => {
    window.ipcApi.updateTrayPlayback?.({
      title,
      artist,
      status,
      request,
      trackId,
      volume,
      canPrevious,
      canNext,
      theme,
      keepOpen,
      canLike,
      isLiked
    });
  }, [
    title,
    artist,
    status,
    request,
    trackId,
    volume,
    canPrevious,
    canNext,
    theme,
    keepOpen,
    canLike,
    isLiked
  ]);
  useEffect(() => {
    if (!dispatch || !window.ipcApi.on) return;
    return window.ipcApi.on('tray-playback-command', (command) => {
      const action = trayCommandAction(current.current, command, previousVolume.current);
      if (!action) return;
      if (action.type === 'toggle-like') {
        void window.ipcApi
          .updateLike(action.trackId)
          .catch(() =>
            dispatch({
              type: 'music-notice',
              notice: {
                title: 'Like track',
                message: 'Could not update this track’s like. Please try again.'
              }
            })
          );
        return;
      }
      if (action.type === 'set-volume' && current.current.audioRef?.current)
        current.current.audioRef.current.volume = action.volume;
      dispatch(action);
    });
  }, [dispatch]);
}
