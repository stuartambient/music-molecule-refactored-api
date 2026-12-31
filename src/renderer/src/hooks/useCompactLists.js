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
    const hidden = window.ipcApi.on('companion-lists-hidden', () => {
      // An old native close notification must not hide Lists in regular mode.
      if (current.current.minimalmode)
        dispatch({ type: 'mini-mode-playlist', miniModePlaylist: false, library: false });
    });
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
    const snapshot = {
      ...state,
      // set-page intentionally clears omitted flags. Send explicit false values
      // so a previous Compact snapshot cannot keep the native window active.
      minimalmode: Boolean(state.minimalmode),
      player: Boolean(state.player),
      library: Boolean(state.library),
      miniModePlaylist: Boolean(state.miniModePlaylist),
      companionSuspended: Boolean(suspended)
    };
    window.ipcApi.companionListsState(listStatePatch(snapshot, previous.current), ack);
    previous.current = snapshot;
  }, [state, ack, suspended, dispatch]);
  return Boolean(state.minimalmode && state.player && state.miniModePlaylist && loading);
}
