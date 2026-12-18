import { useReducer, useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import { MainAudioContext } from './mainAudioContext';
import usePlayback from './hooks/usePlayback';
import usePlaybackPreferences from './hooks/usePlaybackPreferences';
import useIpcEvent from './hooks/useIpcEvent';
import { PlaybackAudio } from './utility/playbackAudio';
import audioPlayerReducer from './audioPlayerReducer';
import { handlePicture } from './utility/audioUtils';
import { mainThemes, normalizeMainTheme } from '../../shared/themePreferences';

export const AudioPlayerProvider = ({ children }) => {
  const audioRef = useRef(null);
  if (!audioRef.current) audioRef.current = new PlaybackAudio(new Audio());
  /* const trackRef = useRef(null); */

  const initialState = {
    audioRef,
    playbackTrack: null,
    playbackStartTime: 0,
    playbackBackend: 'builtin',
    trayPopupKeepOpen: false,
    trayPopupPreferenceRevision: 0,
    mpvAudioDevice: 'auto',
    outputPreferenceRevision: 0,
    backendPreferenceRevision: 0,
    playlistGapless: false,
    gaplessPreferenceRevision: 0,
    gaplessTransition: null,
    gaplessBypass: false,
    playbackAlbumPath: null,
    coverPlaybackAlbum: '',
    coverPlaybackTrackIds: [],
    listSelections: {},
    playbackQueue: [],
    playbackRequest: 0,
    playbackError: null,
    artworkRevision: 0,
    trackProblems: {},
    musicNotice: null,
    pendingAdvance: null,
    tracksHasMore: false,
    /* trackRef, */
    home: true,
    update: false,
    player: false,
    library: false,
    tagEditor: false,

    minimalmode: false,
    minimalmodeInfo: false,
    miniModePlaylist: false,
    /*  maximized: false, */
    active: '',
    newtrack: '',
    activeList: '',
    playNext: false,
    playPrev: false,
    nextTrack: '',
    prevTrack: '',
    artist: '',
    title: '',
    album: '',
    cover: '',
    duration: '',
    pause: true,
    volume: 1,
    albums: [],
    albumsPageNumber: 0,
    tracks: [],
    tracksPageNumber: 0,
    shuffledTracksPageNumber: 0,
    covers: [],
    coversPageNumber: 0,
    coversSearchTerm: '',
    coversSearchField: 'metadata',
    coversDateSort: 'DESC',
    coversMissingReq: 'not-requested',
    playlistTracks: [],
    shuffledTracks: [],
    playlistInOrder: [],
    listType: 'files',
    listScroll: true,
    /*     selectedTrackListType: 'file', */
    searchTermFiles: '',
    searchTermAlbums: '',
    randomize: false,
    showMore: null,
    delay: false,
    isLiked: false,
    shuffle: false,
    tracksShuffle: false,
    playlistShuffle: false,
    seeking: false,
    flashDiv: '',
    setup: '',
    mainTheme: normalizeMainTheme(window.initialMainTheme)
  };

  const [startupReady, setStartupReady] = useState(false);
  const [state, send] = useReducer(audioPlayerReducer, initialState);
  const playbackSnapshot = useRef(null);
  const dispatch = useCallback((action) => {
    if (
      [
        'drop-tracks',
        'select-track',
        'advance-track',
        'retry-track',
        'pauseplay',
        'playback-error',
        'toggle-playlist-gapless',
        'hydrate-playlist-gapless',
        'set-mpv-audio-device',
        'hydrate-mpv-audio-device',
        'set-playback-backend',
        'hydrate-playback-backend'
      ].includes(action.type)
    ) {
      send({ ...action, playbackSnapshot: playbackSnapshot.current?.() });
    } else {
      send(action);
    }
  }, []);
  useIpcEvent('mpv-output-notice', (notice) =>
    dispatch({ type: 'music-notice', notice: { title: 'Audio output', message: notice.message } })
  );
  useIpcEvent('catalog-changed', (kind) => dispatch({ type: 'catalog-changed', kind }));
  useIpcEvent('catalog-tracks-updated', (tracks) =>
    dispatch({ type: 'catalog-tracks-updated', tracks })
  );
  const lastArtworkRefresh = useRef(0);
  useEffect(() => {
    const revision = state.artworkRevision || 0;
    if (revision === lastArtworkRefresh.current) return;
    lastArtworkRefresh.current = revision;
    const track = state.playbackTrack;
    if (!track) return;
    let cancelled = false;
    const request = state.playbackRequest;
    window.ipcApi
      .getCover(track.audiotrack)
      .then((image) => {
        if (!cancelled)
          dispatch({
            type: 'set-cover',
            request,
            artworkRevision: revision,
            cover: image ? handlePicture(image) : 'not available'
          });
      })
      .catch((error) => console.warn('Artwork refresh failed:', error.message));
    return () => {
      cancelled = true;
    };
  }, [state.artworkRevision, state.playbackTrack, state.playbackRequest, dispatch]);
  usePlayback(state, dispatch, playbackSnapshot);
  usePlaybackPreferences(state, dispatch);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove(...mainThemes);
    root.classList.add(normalizeMainTheme(state.mainTheme));
  }, [state.mainTheme]);

  useEffect(() => {
    const startTheme = normalizeMainTheme(window.initialMainTheme);
    console.log('startTheme: ', startTheme);
    dispatch({ type: 'set-main-theme', mainTheme: startTheme });
  }, [dispatch]);

  const setInitialPage = useCallback(
    (val) => {
      dispatch({
        type: 'set-page',
        home: val === 'home' ? true : false,
        update: val === 'update' ? true : false,
        player: false,
        library: false,
        tagEditor: false
      });
    },
    [dispatch]
  );

  useEffect(() => {
    let current = true;
    const checkTable = async () => {
      const [isPopulated] = await Promise.all([
        window.ipcApi.getRoots(),
        window.ipcApi.getPreferences()
      ]);
      if (!current) return;
      /* console.log('isPopulated: ', isPopulated.length, 'type: ', Array.isArray(isPopulated)); */
      if (isPopulated.length === 0) {
        setInitialPage('update');
        dispatch({
          type: 'config-options',
          setup: 'setup'
        });
      } else if (isPopulated.length > 0) {
        setInitialPage('home');
        /*   dispatch({
          type: 'database-populated',
          databasePopulated: true
        }); */
      }
    };
    checkTable()
      .catch((error) => console.error('Initial page setup failed:', error))
      .finally(() => {
        if (current) setStartupReady(true);
      });
    return () => {
      current = false;
    };
  }, [setInitialPage, dispatch]);

  return (
    <MainAudioContext.Provider value={{ state, dispatch, startupReady }}>
      {children}
    </MainAudioContext.Provider>
  );
};
