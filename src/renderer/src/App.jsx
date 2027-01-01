import { useEffect, useCallback, useState } from 'react';
import classNames from 'classnames';
import { useAudioPlayer } from './mainAudioContext';
import useCompactLists from './hooks/useCompactLists';
import useAttachedEqualizer from './hooks/useAttachedEqualizer';
import useMusicDrop from './hooks/useMusicDrop';
import useExplorerOpen from './hooks/useExplorerOpen';
import useTrayPlayback from './hooks/useTrayPlayback';
import useVisualizer from './hooks/useVisualizer';
import useIpcEvent from './hooks/useIpcEvent';
import { normalizeMainTheme } from '../../shared/themePreferences';

import ScanProgress from './components/ScanProgress';
import { shuffledPlaylistOrder } from './utility/playlistOrder.js';
import CatalogWelcome from './components/CatalogWelcome';
import PlaybackError from './components/PlaybackError';
import MusicNotice from './components/MusicNotice';
import Player from './components/Player';
import Equalizer from './Equalizer';
import { EqualizerPanelContext } from './equalizerPanelContext';
import ArtworkView from './components/ArtworkView';
import InfiniteList from './components/InfiniteList';
import Home from './components/Home';
import Update from './components/Update';
import MainNav from './components/MainNav';
import Controls from './components/Controls';
import Extras from './components/Extras';
import Stats from './components/Stats';

import './App.css';
import './appstyles/mainThemes.css';

function App() {
  const { state, dispatch, startupReady } = useAudioPlayer();
  const companion = Boolean(window.ipcApi.companionListsState);
  const companionMode = companion && state.minimalmode && state.player;
  const musicDrop = useMusicDrop(state, dispatch);
  useTrayPlayback(state, dispatch);
  useVisualizer(state);
  const [equalizerOpen, setEqualizerOpen] = useState(false);
  const [artworkExpanded, setArtworkExpanded] = useState(false);
  const equalizerVisible = equalizerOpen && state.player && !state.home && !artworkExpanded;
  useEffect(() => {
    if (equalizerVisible) void window.ipcApi.hideEqualizer?.().catch(() => {});
  }, [equalizerVisible]);
  useAttachedEqualizer(equalizerVisible && !state.minimalmode, `${state.library}:${state.maximized}`, () => setEqualizerOpen(false));
  const toggleEqualizer = () => {
    setEqualizerOpen(value => !value);
  };
  const compactListsLoading = useCompactLists(state, dispatch, artworkExpanded);
  const [tagsVisited, setTagsVisited] = useState(false);
  useEffect(() => {
    if (state.tagEditor) setTagsVisited(true);
  }, [state.tagEditor]);
  const openArtwork = useCallback(async () => {
    setArtworkExpanded(true);
    try {
      const opened = await window.ipcApi.artworkView(true);
      if (!opened) setArtworkExpanded(false);
    } catch (error) {
      setArtworkExpanded(false);
      console.error('Unable to expand artwork:', error);
    }
  }, []);
  const closeArtwork = useCallback(async () => {
    try {
      await window.ipcApi.artworkView(false);
    } catch (error) {
      console.error('Unable to restore the previous window:', error);
    } finally {
      setArtworkExpanded(false);
    }
  }, []);

  useExplorerOpen(state, dispatch, startupReady, () => {
    dispatch({ type: 'dismiss-startup-welcome' });
    return artworkExpanded ? closeArtwork() : undefined;
  });

  const handleThemeUpdate = useCallback(async () => {
    const preferences = await window.ipcApi.getPreferences();
    const mainTheme = normalizeMainTheme(preferences?.mainTheme);

    if (mainTheme !== state.mainTheme) {
      console.log('not equal');
      dispatch({
        type: 'set-main-theme',
        mainTheme
      });
    }
  }, [state.mainTheme, dispatch]);

  // Run check when mainTheme changes
  useEffect(() => {
    handleThemeUpdate();
  }, [handleThemeUpdate]);

  const checkMainTheme = () => {
    handleThemeUpdate();
  };

  // Setup subscription once
  /*   useEffect(() => {
    window.api.onMainThemeUpdate(handleThemeUpdate);

    return () => {
      window.api.off('main-theme-updated', handleThemeUpdate);
    };
  }, [handleThemeUpdate]); */

  useIpcEvent('main-theme-updated', checkMainTheme);

  useIpcEvent('track-like-removed', handleLikeRemoved);
  useIpcEvent('track-liked', handleTrackLiked);

  function handleLikeRemoved(id) {
    console.log('track like removed', id);
    dispatch({
      type: 'update-like',
      trackId: id,
      isLiked: 0
    });
    dispatch({
      type: 'tracks-update-like',
      payload: {
        track_id: id,
        field: 'like',
        value: 0
      }
    });
  }

  function handleTrackLiked(id) {
    console.log('track liked', id);
    dispatch({
      type: 'update-like',
      trackId: id,
      isLiked: 1
    });
    dispatch({
      type: 'tracks-update-like',
      payload: {
        track_id: id,
        field: 'like',
        value: 1
      }
    });
  }

  useEffect(() => {
    let subscribed = true;
    const changeScreenMode = () => {
      if (state.minimalmode && state.player) {
        window.ipcApi.screenMode(
          (companion ? 'mini' : state.miniModePlaylist ? 'mini-expanded' : 'mini') + (equalizerVisible ? '-equalizer' : '')
        );
      } else if (!state.minimalmode && state.player && state.library) {
        window.ipcApi.screenMode('player-library');
      } else if (state.player && !state.library) {
        window.ipcApi.screenMode('player');
      } else if (!state.player) {
        window.ipcApi.screenMode('default');
      }
    };
    if (subscribed) {
      changeScreenMode();
    }
    return () => (subscribed = false);
  }, [state.minimalmode, state.player, state.miniModePlaylist, state.library, companion, equalizerVisible]);

  const handleUpdateLike = async (id) => {
    if (!id) return;
    /* await window.api.updateLike(id); */
    await window.ipcApi.updateLike(id);
  };

  const handlePlayerControls = (e) => {
    console.log('handlePlayerControls: ', e.currentTarget.id);
    switch (e.currentTarget.id) {
      case 'stop':
        dispatch({
          type: 'reset',
          pause: true
        });
        break;
      case 'playlist':
        dispatch({
          type: 'library'
        });
        break;
      case 'pauseplay':
        dispatch({
          type: 'pauseplay'
        });
        break;

      case 'backward':
        dispatch({ type: 'advance-track', direction: -1 });
        break;
      case 'forward':
        dispatch({ type: 'advance-track', direction: 1 });
        break;
      case 'like':
        if (!state.playbackTrack?.temporary) handleUpdateLike(state.active);
        break;
      case 'shuffle':
        if (state.listType === 'files') {
          if (state.activeList === 'tracklistActive') {
            dispatch({ type: 'reset', pause: true, selectionList: 'tracklistActive' });
          }
          dispatch({
            type: 'tracks-shuffle',
            tracksShuffle: !state.tracksShuffle
          });
          dispatch({
            type: 'tracks-pagenumber',
            tracksPageNumber: 0
          });
          dispatch({
            type: 'reset-tracks',
            tracks: []
          });
        }
        if (state.listType === 'playlist') {
          dispatch({
            type: 'playlist-shuffle',
            expectedPlaylist: state.playlistTracks,
            order: state.playlistShuffle
              ? undefined
              : shuffledPlaylistOrder(state.playlistTracks.length)
          });
        }

        break;
      case 'miniplayer':
        if (state.miniModePlaylist) {
          return dispatch({
            type: 'exit-mini-to-full',
            miniModePlaylist: !state.miniModePlaylist,
            minimalmode: !state.minimalmode
          });
        }
        if (state.library && !state.minimalmode) {
          return dispatch({
            type: 'enter-mini-from-fullplaylist',
            miniModePlaylist: true,
            minimalmode: true
          });
        }

        dispatch({
          type: 'player-minimode',
          minimalmode: !state.minimalmode,
          home: false,
          update: false,
          player: true
        });
        break;
      default:
        return;
    }
  };

  const handleWindowAction = (action) => {
    window.ipcApi.windowAction(action);
  };

  const handleMenu = () => {
    window.ipcApi.showContextMenu(1, 'menu');
  };

  const handleMainNav = async (e) => {
    if (state.setup) {
      dispatch({
        type: 'config-options',
        setup: ''
      });
    }
    switch (e.currentTarget.id) {
      case 'menu':
        handleMenu();
        break;
      case 'close':
        handleWindowAction('close');
        break;
      case 'minimize':
        handleWindowAction('minimize');
        break;
      case 'maximize':
        handleWindowAction('maximize');
        break;

      case 'albums':
        dispatch({
          type: 'set-page',
          home: true,
          update: false,
          player: false,
          library: false,
          tagEditor: false
        });
        break;
      case 'home':
        dispatch({
          type: 'set-page',
          home: true,
          update: false,
          player: false,
          library: false,
          tagEditor: false
        });
        break;
      case 'update':
        dispatch({
          type: 'set-page',
          home: false,
          update: true,
          player: false,
          library: false,
          tagEditor: false
        });
        break;
      case 'player':
        dispatch({
          type: 'set-page',
          home: false,
          update: false,
          player: true,
          library: false,
          tagEditor: false
        });
        break;
      case 'tag-editor':
        dispatch({
          type: 'set-page',
          home: false,
          update: false,
          player: false,
          library: false,
          tagEditor: true
        });
        break;
      case 'playerplaylist':
        dispatch({
          type: 'set-page',
          home: false,
          update: false,
          player: true,
          library: true,
          tagEditor: false
        });
        break;
      case 'mini-mode':
        if (state.miniModePlaylist) {
          return dispatch({
            type: 'exit-mini-to-full',
            miniModePlaylist: !state.miniModePlaylist,
            minimalmode: !state.minimalmode
          });
        }
        if (state.library && !state.minimalmode) {
          return dispatch({
            type: 'enter-mini-from-fullplaylist',
            miniModePlaylist: true,
            minimalmode: true
          });
        }

        dispatch({
          type: 'player-minimode',
          minimalmode: !state.minimalmode,
          home: false,
          update: false,
          player: true,
          tagEditor: false
        });

        break;
      case 'mini-mode-playlist':
        dispatch({
          type: 'mini-mode-playlist',
          miniModePlaylist: !state.miniModePlaylist,
          library: !state.library
        });
        break;
      default:
        return;
    }
  };

  const containerClassNames = classNames(`container ${state.mainTheme}`, {
    'artwork-expanded': artworkExpanded,
    'has-equalizer-panel': equalizerVisible && state.minimalmode,
    'container-home': state.home || state.tagEditor,
    'container-update': state.update,
    'container-mini-expanded': state.miniModePlaylist && !companionMode,
    'container-minimal': state.minimalmode && state.player,
    'container-maximized': state.maximized,
    'container-player':
      state.player && !state.minimalmode && !state.miniModePlaylist && state.library,
    'container-centered':
      state.player && !state.minimalmode && !state.miniModePlaylist && !state.library
  });

  return (
    <EqualizerPanelContext.Provider value={state.player && !state.home ? {open: equalizerVisible, toggle: toggleEqualizer} : null}>
    <div
      className={containerClassNames}
      data-file-drop-target={musicDrop.target || undefined}
      onDragOver={musicDrop.onDragOver}
      onDragLeave={musicDrop.onDragLeave}
      onDrop={musicDrop.onDrop}
    >
      {window.testProfile && (
        <div className="test-profile-badge" role="status">
          TEST PROFILE
        </div>
      )}
      {state.player && !state.library && !state.minimalmode ? null : (
        <MainNav onClick={handleMainNav} compactListsLoading={compactListsLoading} />
      )}
      {/* {state.home && !state.minimalmode && <Home />} */}
      <Home />
      {state.update && <Update />}
      {/*  open to all pages */}
      {state.player || state.home ? (
        <Player onExpandArtwork={openArtwork}>
          {!state.minimalmode && (
            <>
              <Controls handlePlayerControls={handlePlayerControls} />
              {!state.home && <Extras handlePlayerControls={handlePlayerControls} />}
            </>
          )}
        </Player>
      ) : null}
      {(state.tagEditor || tagsVisited) && <Stats visible={Boolean(state.tagEditor)} />}
      {state.minimalmode && <Controls handlePlayerControls={handlePlayerControls} />}
      {state.minimalmode && equalizerVisible && <div className="docked-equalizer-panel compact-equalizer-panel"><Equalizer embedded onClose={() => setEqualizerOpen(false)} /></div>}

      {state.player || state.miniModePlaylist || state.home || state.update || state.tagEditor ? (
        <InfiniteList active={!companionMode} queryActive />
      ) : null}
      {artworkExpanded && <ArtworkView onExit={closeArtwork} onControl={handlePlayerControls} />}
      {/* Keep non-draggable notices after the window's draggable surfaces. */}
      <ScanProgress
        visible={
          !artworkExpanded &&
          Boolean(
            state.minimalmode || state.library || state.home || state.update || state.tagEditor
          )
        }
      />
      {!(companionMode && state.miniModePlaylist) && <PlaybackError />}
      {!(companionMode && state.miniModePlaylist) && <MusicNotice />}
      {state.startupWelcome && (
        <CatalogWelcome
          onChoose={(page) => dispatch({ type: 'choose-startup', page })}
          onClose={() => dispatch({ type: 'dismiss-startup-welcome' })}
        />
      )}
    </div>
    </EqualizerPanelContext.Provider>
  );
}

export default App;
