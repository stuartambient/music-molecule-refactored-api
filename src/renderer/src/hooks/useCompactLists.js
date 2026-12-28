import { useEffect, useRef, useState } from 'react';
import { listStatePatch, samePlaylistEntries } from '../../../shared/companionLists';
export default function useCompactLists(state, dispatch, suspended = false) {
  const current = useRef(state);
  current.current = state;
  const previous = useRef({});
  const [ack, setAck] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!window.ipcApi.companionListsState) return;
    const action = window.ipcApi.on('companion-lists-action', (request) => {
      const state = current.current;
      if (!state.minimalmode || !state.player || !state.miniModePlaylist) {
        setAck(request.id);
        return;
      }
      const next = { ...request.action };
      if (next.expectedPlaylist) {
        if (!samePlaylistEntries(next.expectedPlaylist, current.current.playlistTracks)) {
          setAck(request.id);
          return;
        }
        next.expectedPlaylist = current.current.playlistTracks;
      }
      dispatch(next);
      setAck(request.id);
    });
    const loadingStatus = window.ipcApi.on('companion-lists-loading', (value) =>
      setLoading(value === true)
    );
    const hidden = window.ipcApi.on('companion-lists-hidden', () =>
      dispatch({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false })
    );
    return () => {
      action();
      hidden();
      loadingStatus();
    };
  }, [dispatch]);
  useEffect(() => {
    if (!window.ipcApi.companionListsState) return;
    if (state.minimalmode && !state.miniModePlaylist && state.playlistLoading)
      dispatch({ type: 'playlist-loading', loading: false });
    // Keep ordinary full-player sessions free of companion snapshot traffic.
    if (!state.minimalmode && !previous.current.minimalmode) return;
    const snapshot = { ...state, companionSuspended: suspended };
    window.ipcApi.companionListsState(listStatePatch(snapshot, previous.current), ack);
    previous.current = snapshot;
  }, [state, ack, suspended, dispatch]);
  return Boolean(state.minimalmode && state.player && state.miniModePlaylist && loading);
}
