import { validListBrowse } from '../../shared/listBrowsing.js';
import { startupNavigation } from '../../shared/startupPage.js';
import {
  advancePlayback,
  selectPlaybackTrack,
  rememberPlaybackPosition,
  rememberedPlaybackTime,
  getAdjacentTrack,
  getPlaybackQueue,
  getPlaybackPosition
} from './utility/playbackState.js';
import { normalizeAudioDevice } from '../../shared/audioOutput.js';
import { recordTrackProblem, clearTrackProblem } from './utility/trackProblems.js';
import { withoutListSelection } from './utility/listSelection.js';
import { getCoverPlaybackAlbum } from './utility/coverPlayback.js';
import { refreshTrackMetadata } from './utility/refreshTrackMetadata.js';
import { applyPlaylistOrder, reconcilePlaylistShuffle } from './utility/playlistOrder.js';

function setPlaylistGapless(state, enabled) {
  if (state.playlistGapless === enabled) return state;
  const active = state.activeList === 'playlistActive' && state.playbackTrack;
  return {
    ...state,
    playlistGapless: enabled,
    gaplessBypass: false,
    gaplessTransition: null,
    ...(active
      ? {
          playbackStartTime: rememberedPlaybackTime(state),
          playbackRequest: state.playbackRequest + 1,
          playbackError: null,
          duration: '',
          delay: false
        }
      : {})
  };
}

const pageRevisionFields = {
  'add-tracks': 'tracksRevision',
  'tracks-playlist': 'tracksRevision',
  'tracks-load-failed': 'tracksRevision',
  'albums-playlist': 'albumsRevision',
  'set-covers': 'coversRevision'
};

const audioPlayerReducer = (state, action) => {
  const revisionField = pageRevisionFields[action.type];
  if (
    revisionField &&
    action.revision !== undefined &&
    action.revision !== (state[revisionField] || 0)
  )
    return state;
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
    ].includes(action.type) &&
    (action.request === undefined || action.request === state.playbackRequest)
  ) {
    state = rememberPlaybackPosition(state, action.playbackSnapshot, action.ended);
  }
  if (action === 'set-next-track') {
    console.log('action: ', action);
  }
  // Replacing or stopping the Playlist also releases any Covers play indication.
  if (
    ['playlist-clear', 'load-playlist', 'stop-this-album', 'reset-queue'].includes(action.type) ||
    (action.type === 'reset' && !action.preserveCoverAlbum) ||
    (action.type === 'load-liked-playlist' && action.playlistTracks?.length) ||
    (action.type === 'drop-tracks' && action.mode !== 'append')
  ) {
    if (state.coverPlaybackAlbum)
      state = { ...state, coverPlaybackAlbum: '', coverPlaybackTrackIds: [] };
  }
  if (action.type === 'drop-tracks')
    state = { ...state, startupWelcome: false, navigationTouched: true };
  switch (action.type) {
    case 'list-browse': {
      if (
        !validListBrowse(action.field, action.value) ||
        state.listBrowsing?.[action.field] === action.value
      )
        return state;
      return { ...state, listBrowsing: { ...state.listBrowsing, [action.field]: action.value } };
    }
    case 'list-page-status': {
      if (JSON.stringify(state.listPageStatus) === JSON.stringify(action.status)) return state;
      return { ...state, listPageStatus: action.status };
    }
    case 'initialize-startup':
      if (state.navigationTouched || state.playbackTrack || state.playlistTracks?.length)
        return state;
      return { ...state, ...action.navigation, startupWelcome: action.showWelcome };
    case 'choose-startup':
      return {
        ...state,
        ...startupNavigation(action.page),
        startupWelcome: false,
        navigationTouched: true
      };
    case 'dismiss-startup-welcome':
      return { ...state, startupWelcome: false };
    case 'catalog-tracks-updated':
      return refreshTrackMetadata(state, action.tracks);
    case 'album-cover-selected':
      return {
        ...state,
        covers: state.covers.map((album) =>
          album.fullpath === action.path ? { ...album, img: action.img } : album
        )
      };
    case 'catalog-changed': {
      if (action.kind === 'files')
        return {
          ...state,
          tracksRevision: (state.tracksRevision || 0) + 1,
          tracks: [],
          tracksPageNumber: 0,
          tracksHasMore: false,
          playbackQueue:
            state.activeList === 'tracklistActive' ? getPlaybackQueue(state) : state.playbackQueue
        };
      if (action.kind === 'folders')
        return {
          ...state,
          albumsRevision: (state.albumsRevision || 0) + 1,
          coversRevision: (state.coversRevision || 0) + 1,
          albums: [],
          albumsPageNumber: 0,
          covers: [],
          coversPageNumber: 0
        };
      return state;
    }
    case 'set-playback-backend':
    case 'hydrate-playback-backend': {
      if (action.type === 'hydrate-playback-backend' && state.backendPreferenceRevision)
        return state;
      const backend = action.backend === 'mpv' ? 'mpv' : 'builtin';
      if (backend === (state.playbackBackend || 'builtin')) return state;
      return {
        ...state,
        playbackBackend: backend,
        backendPreferenceRevision:
          action.type === 'set-playback-backend'
            ? (state.backendPreferenceRevision || 0) + 1
            : state.backendPreferenceRevision || 0,
        gaplessTransition: null,
        mpvTransition: null,
        gaplessBypass: false,
        ...(state.playbackTrack
          ? {
              playbackStartTime: rememberedPlaybackTime(state),
              playbackRequest: state.playbackRequest + 1,
              playbackError: null,
              duration: '',
              delay: false
            }
          : {})
      };
    }
    case 'set-mpv-audio-device':
    case 'hydrate-mpv-audio-device': {
      if (action.type === 'hydrate-mpv-audio-device' && state.outputPreferenceRevision)
        return state;
      const device = normalizeAudioDevice(action.device);
      if (device === (state.mpvAudioDevice || 'auto')) return state;
      return {
        ...state,
        mpvAudioDevice: device,
        outputPreferenceRevision:
          action.type === 'set-mpv-audio-device'
            ? (state.outputPreferenceRevision || 0) + 1
            : state.outputPreferenceRevision || 0,
        ...(state.playbackBackend === 'mpv' && state.playbackTrack
          ? {
              playbackStartTime: rememberedPlaybackTime(state),
              playbackRequest: state.playbackRequest + 1,
              mpvTransition: null,
              playbackError: null,
              duration: '',
              delay: false
            }
          : {})
      };
    }
    case 'mpv-transition': {
      if (
        state.playbackBackend !== 'mpv' ||
        state.activeList === 'albumTracksActive' ||
        action.request !== state.playbackRequest
      )
        return state;
      const next = getAdjacentTrack(state, 1);
      if (
        !next ||
        next.index !== action.index ||
        next.track.track_id !== action.trackId ||
        next.track.audiotrack !== action.trackPath
      )
        return state;
      return {
        ...selectPlaybackTrack(rememberPlaybackPosition(state, null, true), {
          ...next,
          list: state.activeList,
          play: true
        }),
        mpvTransition: action.token
      };
    }
    case 'toggle-playlist-gapless':
      return {
        ...setPlaylistGapless(state, !state.playlistGapless),
        gaplessPreferenceRevision: (state.gaplessPreferenceRevision || 0) + 1
      };
    case 'hydrate-playlist-gapless':
      return state.gaplessPreferenceRevision ? state : setPlaylistGapless(state, action.enabled);
    case 'gapless-transition': {
      if (
        !state.playlistGapless ||
        state.activeList !== 'playlistActive' ||
        action.request !== state.playbackRequest
      )
        return state;
      const next = getAdjacentTrack(state, 1);
      if (
        !next ||
        next.index !== action.index ||
        next.track.track_id !== action.trackId ||
        next.track.audiotrack !== action.trackPath
      )
        return state;
      const completed = rememberPlaybackPosition(state, null, true);
      return {
        ...selectPlaybackTrack(completed, { ...next, list: 'playlistActive', play: true }),
        gaplessTransition: action.token
      };
    }
    case 'gapless-fallback':
      return action.request === state.playbackRequest &&
        state.playlistGapless &&
        state.activeList === 'playlistActive'
        ? {
            ...state,
            gaplessBypass: true,
            gaplessTransition: null,
            playbackRequest: state.playbackRequest + 1,
            playbackStartTime: action.position || 0,
            duration: '',
            delay: false,
            musicNotice: {
              title: 'Standard playback for this track',
              message:
                (action.reason ? action.reason + ' ' : '') +
                'This track will use standard playback; gapless will be tried again on the next track.'
            }
          }
        : state;
    case 'music-notice':
      return { ...state, musicNotice: action.notice };
    case 'music-notice-result':
      return state.musicNotice?.id === action.id ? { ...state, musicNotice: action.notice } : state;
    case 'dismiss-music-notice':
      return { ...state, musicNotice: null };
    case 'set-tray-popup-keep-open':
      return {
        ...state,
        trayPopupKeepOpen: action.enabled === true,
        trayPopupPreferenceRevision: (state.trayPopupPreferenceRevision || 0) + 1
      };
    case 'hydrate-tray-popup-keep-open':
      return { ...state, trayPopupKeepOpen: action.enabled === true };
    case 'library': {
      return { ...state, library: !state.library };
    }
    case 'pauseplay': {
      if (!state.playbackTrack) return state;
      if (state.playbackError)
        return {
          ...state,
          pendingAdvance: null,
          playbackStartTime: rememberedPlaybackTime(state),
          playbackError: null,
          playbackRequest: state.playbackRequest + 1,
          pause: false,
          delay: false
        };
      return {
        ...state,
        pause: !state.pause,
        pendingAdvance: state.pendingAdvance ? { play: state.pause } : null
      };
    }
    case 'stop-album-track':
      if (
        state.activeList !== 'albumTracksActive' ||
        state.playbackAlbumPath !== action.albumPath ||
        state.playbackTrack?.track_id !== action.trackId ||
        state.playbackRequest !== action.request
      )
        return state;
      return audioPlayerReducer(state, {
        type: 'reset',
        pause: true,
        selectionList: 'albumTracksActive'
      });
    case 'select-track':
      return selectPlaybackTrack(state, action);
    case 'select-album': {
      return {
        ...state,
        selectedAlbumPath: action.albumPath
      };
    }
    case 'advance-track':
      return advancePlayback(state, action);
    case 'retry-track':
      return state.playbackTrack
        ? {
            ...state,
            playbackStartTime: rememberedPlaybackTime(state),
            playbackError: null,
            playbackRequest: state.playbackRequest + 1,
            pause: false,
            delay: false,
            duration: ''
          }
        : state;
    case 'playback-error':
      return state.playbackTrack && action.request === state.playbackRequest
        ? {
            ...state,
            playbackError: action.error,
            trackProblems:
              action.error?.kind === 'audio-output'
                ? state.trackProblems
                : recordTrackProblem(state, action.error),
            pause: true,
            delay: false,
            seeking: false
          }
        : state;

    case 'pause-on-empty': {
      return { ...state, pause: false };
    }
    case 'direction': {
      return {
        ...state,
        playNext: action.playNext,
        playPrev: action.playPrev
      };
    }
    case 'newtrack': {
      return {
        ...state,
        pause: action.pause,
        newtrack: +action.newtrack,
        artist: action.artist,
        title: action.title,
        album: action.album,
        cover: action.cover,
        active: action.active,
        nextTrack: action.nextTrack,
        prevTrack: action.prevTrack,
        isLiked: action.isLiked,
        activeList: action.activeList,
        playNext: action.playNext,
        playPrev: action.playPrev
        /* selectedTrackListType: action.selectedTrackListType */
      };
    }

    case 'reset': {
      return {
        ...state,
        listSelections: action.selectionList
          ? withoutListSelection(state, action.selectionList)
          : {},
        playbackAlbumPath: null,
        playbackTrack: null,
        playbackStartTime: 0,
        playbackQueue: [],
        playbackRequest: state.playbackRequest + 1,
        playbackError: null,
        pendingAdvance: null,
        delay: false,
        seeking: false,
        isLiked: false,
        newtrack: '',
        activeList: '',
        active: '',
        playNext: false,
        playPrev: false,
        nextTrack: '',
        prevTrack: '',
        artist: '',
        title: '',
        album: '',
        cover:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAyQAAAHGCAIAAAAKe9jzAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAQ9SURBVHhe7cGBAAAAAMOg+VMf4QJVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABw1AC4PgABfvY6uQAAAABJRU5ErkJggg==',
        duration: '',
        pause: action.pause
      };
    }
    case 'duration': {
      if (action.request !== undefined && action.request !== state.playbackRequest) return state;
      return {
        ...state,
        duration: action.duration,
        trackProblems:
          action.request === state.playbackRequest && !state.playbackError
            ? clearTrackProblem(state)
            : state.trackProblems
      };
    }

    case 'set-next-track': {
      /*       console.log('set-next-track payload', action.nextTrack); */
      return {
        ...state,
        nextTrack: action.nextTrack
      };
    }

    case 'set-prev-track': {
      return {
        ...state,
        prevTrack: action.prevTrack
      };
    }
    case 'set-cover': {
      if (
        action.artworkRevision !== undefined &&
        action.artworkRevision !== (state.artworkRevision || 0)
      )
        return state;
      if (action.request !== undefined && action.request !== state.playbackRequest) return state;
      return {
        ...state,
        cover: action.cover
      };
    }

    case 'set-delay': {
      if (action.request !== undefined && action.request !== state.playbackRequest) return state;
      return {
        ...state,
        delay: action.delay
      };
    }

    case 'set-page': {
      return {
        ...state,
        navigationTouched: true,
        startupWelcome: false,
        home: action.home,
        update: action.update,
        player: action.player,
        library: action.library,
        tagEditor: action.tagEditor,
        minimalmode: action.minimalmode,
        miniModePlaylist: action.miniModePlaylist
      };
    }

    case 'set-volume': {
      return {
        ...state,
        volume: action.volume
      };
    }
    case 'player-minimode': {
      return {
        ...state,
        minimalmode: action.minimalmode,
        home: action.home,
        update: action.update,
        player: action.player,
        tagEditor: action.tagEditor
      };
    }

    case 'tracks-playlist': {
      const next = {
        ...state,
        tracks: [...state.tracks, ...action.tracks],
        tracksHasMore: action.hasMore ?? action.tracks.length === 200
      };
      return state.pendingAdvance
        ? advancePlayback(
            { ...next, pendingAdvance: null },
            { direction: 1, play: state.pendingAdvance.play, ended: true }
          )
        : next;
    }
    case 'add-tracks': {
      return {
        ...state,
        tracks: action.tracks,
        tracksHasMore: action.hasMore ?? action.tracks.length === 200
      };
    }
    case 'tracks-load-failed': {
      if (!state.pendingAdvance) return state;
      return {
        ...state,
        pendingAdvance: null,
        tracksHasMore: false,
        pause: true,
        playbackError: action.error
      };
    }

    case 'current-playlist': {
      return {
        ...state,
        /*  tracks: action.tracks */
        playlistTracks: [...state.playlistTracks, ...action.playlistTracks]
      };
    }

    case 'albums-playlist': {
      return {
        ...state,
        albums: action.replace ? action.albums : [...state.albums, ...action.albums]
      };
    }
    case 'sort-tracks': {
      const next =
        state.activeList === 'tracklistActive'
          ? audioPlayerReducer(state, { type: 'reset', pause: true })
          : state;
      return {
        ...next,
        listSelections: withoutListSelection(state, 'tracklistActive'),
        tracksShuffle: false,
        tracksPageNumber: 0,
        tracks: [],
        tracksHasMore: false,
        pendingAdvance: null
      };
    }
    case 'reset-tracks': {
      return {
        ...state,
        tracksHasMore: false,
        pendingAdvance: null,
        tracks: action.tracks
      };
    }

    case 'reset-queue': {
      return {
        ...state,
        listSelections: {},
        playbackAlbumPath: null,
        playbackTrack: null,
        playbackQueue: [],
        playbackError: null,
        newtrack: '',
        nextTrack: '',
        prevTrack: '',
        active: ''
      };
    }

    case 'reset-albums': {
      return {
        ...state,
        albums: action.albums
      };
    }
    case 'tracks-pagenumber': {
      return {
        ...state,
        tracksPageNumber: action.tracksPageNumber
      };
    }
    case 'albums-pagenumber': {
      return {
        ...state,
        albumsPageNumber: action.albumsPageNumber
      };
    }
    case 'mini-mode-playlist': {
      return {
        ...state,
        miniModePlaylist: action.miniModePlaylist,
        library: action.library
      };
    }
    case 'exit-mini-to-full': {
      return {
        ...state,
        miniModePlaylist: action.miniModePlaylist,
        minimalmode: action.minimalmode
      };
    }
    case 'enter-mini-from-fullplaylist': {
      return {
        ...state,
        miniModePlaylist: action.miniModePlaylist,
        minimalmode: action.minimalmode
      };
    }

    case 'drop-tracks': {
      if (!action.tracks?.length) return state;
      const queue = [...state.playlistTracks, ...action.tracks];
      const view = {
        player: true,
        library: Boolean(state.library),
        home: false,
        update: false,
        tagEditor: false,
        listType: 'playlist',
        minimalmode: action.mode === 'append' && Boolean(state.minimalmode),
        minimalmodeInfo:
          action.mode === 'append' && state.minimalmode ? state.minimalmodeInfo : false,
        miniModePlaylist:
          action.mode === 'append' && Boolean(state.minimalmode && state.miniModePlaylist)
      };
      const next = { ...state, ...view, playlistTracks: queue };
      if (action.mode === 'append' && state.playbackTrack && state.active) return next;
      return selectPlaybackTrack(
        {
          ...next,
          playlistShuffle: false,
          playlistInOrder: queue,
          listSelections: withoutListSelection(next, 'playlistActive')
        },
        {
          track: action.tracks[0],
          index: state.playlistTracks.length,
          list: 'playlistActive',
          queue,
          play: true
        }
      );
    }

    case 'load-liked-playlist': {
      const playlistTracks = action.playlistTracks;
      if (!playlistTracks?.length) return state;
      const next = {
        ...state,
        playlistTracks,
        playlistOrigin: action.partial ? null : 'liked',
        playlistShuffle: false,
        playlistInOrder: playlistTracks
      };
      if (state.activeList !== 'playlistActive' || !state.playbackTrack) return next;
      const index = playlistTracks.findIndex(
        (track) =>
          track.track_id === state.active && track.audiotrack === state.playbackTrack.audiotrack
      );
      if (index < 0 && action.partial) return next;
      if (index < 0)
        return audioPlayerReducer(next, {
          type: 'reset',
          pause: true,
          selectionList: 'playlistActive'
        });
      return {
        ...next,
        newtrack: index,
        isLiked: true,
        nextTrack: playlistTracks[index + 1]?.track_id || '',
        prevTrack: playlistTracks[index - 1]?.track_id || '',
        listSelections: {
          ...state.listSelections,
          playlistActive: { ...state.listSelections?.playlistActive, index }
        }
      };
    }

    case 'load-playlist': {
      // A new M3U replaces the Playlist, so release its previous playback even
      // when that track also occurs in the new file. Later loading batches only
      // extend the rows: they must not interrupt playback started from this list.
      const replacingPlayback = action.replacePlayback !== false;
      const next =
        replacingPlayback && state.activeList === 'playlistActive'
          ? audioPlayerReducer(state, {
              type: 'reset',
              pause: true,
              selectionList: 'playlistActive'
            })
          : state;
      return {
        ...next,
        ...(replacingPlayback
          ? { listSelections: withoutListSelection(next, 'playlistActive') }
          : {}),
        playlistTracks: action.playlistTracks,
        playlistOrigin: 'm3u',
        ...(replacingPlayback ? { playlistShuffle: false } : {})
      };
    }

    case 'play-album': {
      return {
        ...state,
        playlistTracks: [
          ...state.playlistTracks,
          ...action.playlistTracks.filter(
            (p) => !state.playlistTracks.find((d) => d.track_id === p.track_id)
          )
        ]
      };
    }

    case 'play-this-album': {
      // Clear or another queue edit wins over a late availability response.
      if (action.expectedPlaylist && action.expectedPlaylist !== state.playlistTracks) return state;
      if (!action.playlistTracks?.length) return state;
      const next = {
        ...state,
        playlistOrigin: 'album',
        coverPlaybackAlbum: action.albumPath || '',
        coverPlaybackTrackIds: action.albumPath
          ? action.playlistTracks.map((track) => track.track_id)
          : [],
        playlistTracks: action.playlistTracks,
        listType: 'playlist',
        newtrack: 0,
        activeList: action.list
      };
      return action.play
        ? selectPlaybackTrack(next, {
            track: action.playlistTracks[0],
            index: 0,
            list: 'playlistActive',
            queue: action.playlistTracks,
            play: true
          })
        : next;
    }

    case 'start-album': {
      return {
        ...state,
        pause: false
      };
    }

    case 'stop-this-album': {
      return {
        ...state,
        playlistOrigin: null,
        listSelections: withoutListSelection(state, 'playlistActive'),
        playbackAlbumPath: null,
        playbackTrack: null,
        playbackQueue: [],
        playbackError: null,
        playlistTracks: [],
        pause: true
      };
    }

    case 'pause-on-change': {
      return {
        ...state,
        pause: action.pause
      };
    }

    case 'track-to-playlist': {
      return {
        ...state,
        playlistTracks: [
          ...state.playlistTracks,
          ...action.playlistTracks.filter(
            (p) => !state.playlistTracks.find((d) => d.track_id === p.track_id)
          )
        ]
      };
    }

    case 'set-covers': {
      /* const key = 'fullpath'; */
      return {
        ...state,
        covers: action.replace ? action.covers : [...state.covers, ...action.covers]
      };
    }

    case 'set-covers-pagenumber': {
      return {
        ...state,
        coversPageNumber: action.coversPageNumber
      };
    }

    case 'set-list-type': {
      return {
        ...state,
        listType: action.listType
      };
    }
    case 'playlist-clear': {
      return {
        ...state,
        playlistOrigin: null,
        listSelections: withoutListSelection(state, 'playlistActive'),
        playbackAlbumPath: null,
        playbackTrack: null,
        playbackQueue: [],
        playbackError: null,
        activeList: '',
        playlistTracks: action.playlistTracks,
        newtrack: action.newtrack,
        active: action.active,
        nextTrack: action.nextTrack,
        prevTrack: action.prevTrack,
        artist: action.artist,
        title: action.title,
        album: action.album,
        cover:
          'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAyQAAAHGCAIAAAAKe9jzAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAQ9SURBVHhe7cGBAAAAAMOg+VMf4QJVAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABw1AC4PgABfvY6uQAAAABJRU5ErkJggg==',
        duration: action.duration,
        pause: action.pause
      };
    }

    case 'remove-track': {
      const previous = state.playlistTracks;
      const playlistTracks = previous.filter((track) => track.track_id !== action.id);
      if (playlistTracks.length === previous.length) return state;
      const next = {
        ...state,
        playlistTracks,
        coverPlaybackAlbum: getCoverPlaybackAlbum({ ...state, playlistTracks }),
        coverPlaybackTrackIds: (state.coverPlaybackTrackIds || []).filter((id) => id !== action.id),
        ...(state.playlistInOrder
          ? {
              playlistInOrder: state.playlistInOrder.filter((track) => track.track_id !== action.id)
            }
          : {})
      };
      // Playlist edits must not move playback that belongs to Tracks or Albums.
      if (state.activeList !== 'playlistActive' || !state.playbackTrack) return next;
      const position = getPlaybackPosition(state, previous);
      const indexBefore = (index) =>
        previous.slice(0, index).filter((track) => track.track_id !== action.id).length;
      if (state.active !== action.id) {
        // Rebase the same occurrence without recreating or seeking its transport.
        const index = indexBefore(position);
        return position < 0
          ? next
          : {
              ...next,
              newtrack: index,
              nextTrack: playlistTracks[index + 1]?.track_id || '',
              prevTrack: playlistTracks[index - 1]?.track_id || '',
              listSelections: {
                ...state.listSelections,
                playlistActive: { ...state.listSelections?.playlistActive, index }
              }
            };
      }
      const successor = previous.findIndex(
        (track, index) => index > position && track.track_id !== action.id
      );
      const cleared = { ...next, gaplessTransition: null, mpvTransition: null };
      if (successor < 0)
        return audioPlayerReducer(cleared, {
          type: 'reset',
          pause: true,
          selectionList: 'playlistActive',
          // Earlier album tracks may still be queued after removing the last playing entry.
          preserveCoverAlbum: true
        });
      return selectPlaybackTrack(cleared, {
        track: previous[successor],
        index: indexBefore(successor),
        list: 'playlistActive',
        queue: playlistTracks,
        play: !state.pause
      });
    }

    case 'mini-mode-info': {
      return {
        ...state,
        minimalmodeInfo: action.minimalmodeInfo
      };
    }

    case 'shuffle-reset': {
      return {
        ...state,
        newtrack: action.newtrack
      };
    }
    case 'tracks-shuffle': {
      return {
        ...state,
        tracksShuffle: action.tracksShuffle
      };
    }

    case 'playlist-loading':
      return { ...state, playlistLoading: action.loading };
    case 'playlist-shuffle':
    case 'playlist-reorder':
      return applyPlaylistOrder(state, action);

    case 'seeking': {
      return { ...state, seeking: action.seeking };
    }
    case 'covers-date-sort': {
      return {
        ...state,
        coversRevision: (state.coversRevision || 0) + 1,
        coversDateSort: action.coversDateSort,
        covers: action.covers,
        coversPageNumber: action.coversPageNumber
      };
    }

    case 'covers-refresh': {
      return {
        ...state,
        coversRevision: (state.coversRevision || 0) + 1,
        coversMissingReq: action.coversMissingReq,
        covers: action.covers,
        coversPageNumber: action.coversPageNumber,
        coversSearchTerm: action.coversSearchTerm,
        coversSearchField: action.coversSearchField || 'metadata',
        coversDateSort: action.coversDateSort
      };
    }

    case 'config-options': {
      return {
        ...state,
        setup: action.setup
      };
    }

    case 'covers-missing-request': {
      return {
        ...state,
        coversRevision: (state.coversRevision || 0) + 1,
        covers: action.covers,
        coversPageNumber: action.coversPageNumber,
        coversMissingReq: action.coversMissingReq
      };
    }

    case 'covers-search-term': {
      return {
        ...state,
        coversRevision: (state.coversRevision || 0) + 1,
        coversSearchTerm: action.coversSearchTerm,
        coversSearchField: action.coversSearchField || 'metadata',
        covers: action.covers,
        coversPageNumber: action.coversPageNumber
      };
    }
    case 'flash-div': {
      return {
        ...state,
        flashDiv: action.flashDiv
      };
    }
    case 'reset-flash-div':
      return { ...state, flashDiv: null };

    case 'list-scroll-option':
      return {
        ...state,
        listScroll: !state.listScroll
      };

    case 'update-like':
      if (action.trackId !== undefined && action.trackId !== state.active) return state;
      if (action.request !== undefined && action.request !== state.playbackRequest) return state;
      return {
        ...state,
        isLiked: action.isLiked
      };

    case 'tracks-update-like': {
      const { track_id, field, value } = action.payload;
      /*    console.log(track_id, field, value); */
      return {
        ...state,
        tracks: state.tracks.map((track) =>
          track.track_id === track_id
            ? {
                ...track,
                [field]: value
              }
            : track
        )
      };
    }

    case 'set-main-theme':
      return {
        ...state,
        mainTheme: action.mainTheme
      };

    default:
      throw new Error(`Unhandled action type: ${action.type}`);
  }
};

export default function reduceAudioPlayer(state, action) {
  return reconcilePlaylistShuffle(state, audioPlayerReducer(state, action), action);
}
