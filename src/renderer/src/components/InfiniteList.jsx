import { useState, useRef, useEffect, useMemo /* , Profiler */ } from 'react';
import { useAudioPlayer } from '../mainAudioContext';
import { getPlaybackPosition, getPlaybackQueue } from '../utility/playbackState';
import { findPlayingAlbum } from '../utility/albumPlayback';
import AlbumTrackList from './AlbumTrackList';
import RememberedList from './RememberedList';
import { selectedTrackIndex } from '../utility/listSelection';

import { v4 as uuidv4 } from 'uuid';
import { Virtuoso } from 'react-virtuoso';
import MediaMenu from './MediaMenu';
import Item from './Item';
import useListBrowse from '../hooks/useListBrowse';
import usePlaylistReorder from '../hooks/usePlaylistReorder';
import Loader from './Loader';
import SearchLoading from './SearchLoading';
import SearchPlaybackTrack from './SearchPlaybackTrack';
import { getSearchPlaybackTrack } from '../utility/trackSearchView';
import { useTracks, useAlbums, useAlbumTracks, usePlaylistDialog } from '../hooks/useDb';
import '../style/InfiniteList.css';

function AlbumListItem({ album, expanded, onToggle, trackCache, ...props }) {
  const { dispatch } = useAudioPlayer();
  const { albumTracks } = useAlbumTracks(expanded ? album.fullpath : null, dispatch, trackCache);
  return (
    <Item
      {...props}
      type="folder"
      id={album.id}
      foldername={album.foldername}
      fullpath={album.fullpath}
      expanded={expanded}
      handleAlbumTracksRequest={onToggle}
      albumsTracks={
        expanded ? <AlbumTrackList tracks={albumTracks} albumPath={album.fullpath} /> : null
      }
    />
  );
}

const InfiniteList = ({ active = true, queryActive = active, surfaceEpoch = 0 }) => {
  const { state, dispatch, remoteLists = false } = useAudioPlayer();
  const [tracksSearchTerm, setTracksSearchTerm] = useListBrowse('tracksSearchTerm');
  const [tracksSearchField, setTracksSearchField] = useListBrowse('tracksSearchField');
  const [tracksSearchDraftField, setTracksSearchDraftField] =
    useListBrowse('tracksSearchDraftField');
  const [albumsSearchTerm, setAlbumsSearchTerm] = useListBrowse('albumsSearchTerm');

  /*   const [mainTheme, setMainTheme] = useState(''); */

  /*   window.getPreferences; */

  // Preserve expansion order so the last unfolded album is the fallback return target.
  const [expandedAlbums, setExpandedAlbums] = useListBrowse('expandedAlbums');
  const [filesSortType, setFilesSortType] = useListBrowse('filesSortType');
  const [albumsSortType, setAlbumsSortType] = useListBrowse('albumsSortType');
  const [resetKey, setResetKey] = useListBrowse('resetKey');
  const [albumsResetKey, setAlbumsResetKey] = useListBrowse('albumsResetKey');
  const [playlistReq, setPlaylistReq] = useState('');

  const localTracks = useTracks(
    state.tracksPageNumber,
    tracksSearchTerm,
    filesSortType,
    resetKey,
    state,
    dispatch,
    state.tracksShuffle,
    tracksSearchField,
    queryActive,
    surfaceEpoch
  );
  const localAlbums = useAlbums(
    state.albumsPageNumber,
    albumsSearchTerm,
    albumsSortType,
    albumsResetKey,
    dispatch,
    state.albumsRevision || 0,
    queryActive,
    surfaceEpoch
  );
  const pageStatusKey = JSON.stringify({ tracks: localTracks, albums: localAlbums });
  useEffect(() => {
    if (!remoteLists) dispatch({ type: 'list-page-status', status: JSON.parse(pageStatusKey) });
  }, [remoteLists, dispatch, pageStatusKey]);
  const { tracksLoading, tracksInitialLoading, tracksRequestKey, hasMoreTracks, tracksError } =
    remoteLists ? state.listPageStatus?.tracks || localTracks : localTracks;
  const { albumsLoading, albumsInitialLoading, albumsRequestKey, hasMoreAlbums, albumsError } =
    remoteLists ? state.listPageStatus?.albums || localAlbums : localAlbums;

  const [contSize, setContSize] = useState(0);

  const fileslistRef = useRef(null);
  const playlistRef = useRef(null);
  const albumSnapshot = useRef(null);
  const albumView = useMemo(
    () => ({
      key: JSON.stringify([
        albumsSearchTerm,
        albumsSortType,
        albumsResetKey,
        state.albumsRevision,
        state.tracksRevision
      ]),
      tracks: new Map()
    }),
    [albumsSearchTerm, albumsSortType, albumsResetKey, state.albumsRevision, state.tracksRevision]
  );
  const albumViewKey = albumView.key;
  const albumTrackCache = albumView.tracks;
  const resultsRef = useRef(null);

  /*   useEffect(() => {
    const loadPlayerTheme = async () => {
      const preferences = await window.api.getPreferences();
      console.log('mainTheme; ', preferences.mainTheme);
      setMainTheme(preferences.mainTheme || '');
    };
    loadPlayerTheme();
  }, []); */

  useEffect(() => {
    if (resultsRef.current) {
      const handleResize = () => {
        const contDimension = resultsRef.current.getBoundingClientRect();
        setContSize(contDimension);
      };

      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(resultsRef.current);

      return () => {
        resizeObserver.disconnect();
      };
    }
  }, [resultsRef]);

  useEffect(() => {
    if (state.flashDiv?.id) {
      const timer = setTimeout(() => {
        dispatch({
          type: 'reset-flash-div'
        });
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [dispatch, state.flashDiv]);

  const { playlistLoading, playlistProgress } = usePlaylistDialog(
    playlistReq,
    state.playlistTracks,
    dispatch,
    setPlaylistReq,
    state.playlistOrigin,
    active
  );

  const playlistReorder = usePlaylistReorder(state.playlistTracks, dispatch, playlistLoading);
  useEffect(() => {
    if (active) dispatch({ type: 'playlist-loading', loading: playlistLoading });
  }, [dispatch, playlistLoading, active]);

  const albumSelection = state.listSelections?.albumTracksActive;
  const playingAlbum =
    state.activeList === 'albumTracksActive' && !albumSelection?.completed
      ? findPlayingAlbum(state.albums, state.playbackTrack)
      : null;
  const selectedAlbumPath = state.selectedAlbumPath || albumSelection?.albumPath;
  // Each list keeps its own track when playback moves to another source.
  const rememberedAlbum =
    albumSelection?.trackId && !albumSelection.completed
      ? state.albums.find((album) => album.fullpath === albumSelection.albumPath)
      : null;
  const returnAlbum = playingAlbum || rememberedAlbum;
  const returnTrackId = playingAlbum
    ? state.playbackTrack?.track_id
    : rememberedAlbum
      ? albumSelection.trackId
      : undefined;
  // A playing/unfinished track wins; otherwise keep where the user browsed.
  // The last unfolded album is only a fallback before a view has a snapshot.
  const hasAlbumSnapshot = albumSnapshot.current?.key === albumViewKey;
  const returnAlbumPath =
    returnAlbum?.fullpath || (!hasAlbumSnapshot ? expandedAlbums.at(-1) : undefined);
  const returnAlbumIndex = state.albums.findIndex((album) => album.fullpath === returnAlbumPath);
  const selectedFile = selectedTrackIndex(state, 'tracklistActive', state.tracks);
  const selectedPlaylistTrack = selectedTrackIndex(state, 'playlistActive', state.playlistTracks);

  const searchPlaybackTrack =
    state.listType === 'files' ? getSearchPlaybackTrack(state, tracksSearchTerm) : null;
  const emptySearchResults =
    searchPlaybackTrack && !state.tracks.length && !tracksLoading && !tracksError;
  const playbackPosition =
    state.activeList === 'tracklistActive'
      ? state.tracks.findIndex((track) => track.track_id === state.active)
      : getPlaybackPosition(state, getPlaybackQueue(state));
  const { activeList, listType, listScroll } = state;
  useEffect(() => {
    if (!listScroll || playbackPosition < 0) return;
    const list = activeList === 'playlistActive' ? playlistRef : fileslistRef;
    const showingActiveList =
      (activeList === 'playlistActive' && listType === 'playlist') ||
      (activeList === 'tracklistActive' && listType === 'files');
    if (showingActiveList) {
      list.current?.scrollToIndex({ index: playbackPosition, behavior: 'smooth', align: 'start' });
    }
  }, [playbackPosition, activeList, listType, listScroll]);

  const handleTextSearch = (e) => {
    e.preventDefault();
    const term = e.currentTarget.elements.namedItem('textsearch').value;
    if (state.listType === 'files') {
      if (term === '' || term === tracksSearchTerm) setResetKey(getKey());
      dispatch({
        type: 'reset-tracks',
        tracks: []
      });
      dispatch({
        type: 'tracks-pagenumber',
        tracksPageNumber: 0
      });
      dispatch({
        type: 'set-next-track',
        nextTrack: ''
      });
      dispatch({
        type: 'set-prev-track',
        prevTrack: ''
      });
      setTracksSearchField(tracksSearchDraftField);
      setTracksSearchTerm(term);
    }
    if (state.listType === 'albums') {
      setAlbumsResetKey(getKey());

      dispatch({
        type: 'reset-albums',
        albums: []
      });
      dispatch({
        type: 'albums-pagenumber',
        albumsPageNumber: 0
      });

      setAlbumsSearchTerm(term);
    }
  };

  const handlePlaylistFiles = (e) => {
    switch (e.currentTarget.id) {
      case 'playlist-save':
        return setPlaylistReq('playlist-save');
      case 'playlist-open':
      case 'playlist-liked': {
        return setPlaylistReq(e.currentTarget.id);
      }
      case 'playlist-clear': {
        setPlaylistReq('');
        dispatch({
          type: 'playlist-clear',
          playlistTracks: [],
          newtrack: '',
          active: '',
          nextTrack: '',
          prevTrack: '',
          artist: '',
          title: '',
          album: '',
          duration: '',
          pause: true
        });
        return;
      }
      default:
        return;
    }
  };

  const handleAlbumTracksRequest = (albumPath) => {
    if (!expandedAlbums.includes(albumPath)) {
      dispatch({ type: 'select-album', albumPath });
    } else {
      // Explicitly reopening an album refreshes its tracks and availability.
      albumTrackCache.delete(albumPath);
    }
    setExpandedAlbums((previous) =>
      previous.includes(albumPath)
        ? previous.filter((path) => path !== albumPath)
        : [...previous, albumPath]
    );
  };

  const handleSortClick = (e) => {
    if (state.listType === 'files') {
      dispatch({ type: 'sort-tracks' });
      setFilesSortType(e.currentTarget.id);
      setResetKey(getKey());
    } else if (state.listType === 'albums') {
      dispatch({
        type: 'albums-pagenumber',
        albumsPageNumber: 0
      });
      dispatch({
        type: 'reset-albums',
        albums: []
      });
      setAlbumsSortType(e.currentTarget.id);
      setAlbumsResetKey(getKey());
    }
  };

  const getKey = () => uuidv4();

  const loadMoreTracks = () => {
    if (tracksLoading || !hasMoreTracks) return;

    dispatch({
      type: 'tracks-pagenumber',
      tracksPageNumber: state.tracksPageNumber + 1
    });
  };

  const loadMoreAlbums = () => {
    if (albumsLoading || !hasMoreAlbums) return;
    dispatch({
      type: 'albums-pagenumber',
      albumsPageNumber: state.albumsPageNumber + 1
    });
  };

  const listClassNames = () => {
    if (
      state.player &&
      !state.library &&
      !state.update &&
      !state.home &&
      !state.tagEditor &&
      !state.minimalmode
    ) {
      return 'results results-hidden results-centered';
    }
    if (!state.library && state.player && state.minimalmode) {
      return 'results results-hidden results-hidden-minimal';
    }
    if (
      (!state.library && state.player) ||
      (!state.library && state.update) ||
      (!state.library && state.home) ||
      (!state.library && state.tagEditor)
    ) {
      return 'results results-hidden';
    }

    if (state.library && !state.minimalmode) {
      return `results ${state.mainTheme}`;
    }
    if (state.library && state.minimalmode) {
      return `results results-minimal ${state.mainTheme}`;
    }
  };

  return (
    <div className="list-surface" style={{ display: active ? 'contents' : 'none' }}>
      {state.library === true ? (
        <MediaMenu
          handleSortClick={handleSortClick}
          handleTextSearch={handleTextSearch}
          tracksSearchField={tracksSearchDraftField}
          tracksSearchTerm={tracksSearchTerm}
          albumsSearchTerm={albumsSearchTerm}
          onTracksSearchFieldChange={setTracksSearchDraftField}
          handlePlaylistFiles={handlePlaylistFiles}
          playlistLoading={playlistLoading}
          filesSortType={filesSortType}
          albumsSortType={albumsSortType}
          /* playlistShuffle={state.playlistShuffle} */
        />
      ) : null}
      <div
        className={listClassNames()}
        ref={resultsRef}
        aria-busy={
          state.listType === 'files'
            ? tracksLoading
            : state.listType === 'albums'
              ? albumsLoading
              : playlistLoading
        }
      >
        <SearchLoading
          loading={
            !!state.library &&
            (state.listType === 'files'
              ? tracksInitialLoading
              : state.listType === 'albums'
                ? albumsInitialLoading
                : false)
          }
          requestKey={state.listType === 'files' ? tracksRequestKey : albumsRequestKey}
          label={
            (state.listType === 'files' ? tracksSearchTerm : albumsSearchTerm)
              ? 'Searching…'
              : state.listType === 'files'
                ? 'Loading tracks…'
                : 'Loading albums…'
          }
        />
        {state.listType === 'files' &&
        !searchPlaybackTrack &&
        !state.tracks.length &&
        !tracksLoading &&
        !tracksError ? (
          <div className="noresults">No results</div>
        ) : null}
        {state.listType === 'albums' && !state.albums.length && !albumsLoading && !albumsError ? (
          <div className="noresults">No results</div>
        ) : null}
        <>
          <div
            className={
              state.listType === 'files'
                ? searchPlaybackTrack
                  ? 'files files-with-search-playback'
                  : 'files'
                : 'files-list-hidden'
            }
            style={searchPlaybackTrack ? { height: contSize.height + 'px' } : undefined}
          >
            {searchPlaybackTrack && <SearchPlaybackTrack track={searchPlaybackTrack} />}
            {/* <Profiler id="Virtuoso" onRender={onRender}> */}
            <Virtuoso
              className="files-list"
              style={
                searchPlaybackTrack ? { flex: 1, minHeight: 0 } : { height: contSize.height + 'px' }
              }
              ref={fileslistRef}
              data={state.tracks}
              totalCount={state.tracks.length}
              endReached={loadMoreTracks}
              components={{
                Footer: () => {
                  if (emptySearchResults)
                    return <div className="noresults tracks-search-empty">No search results</div>;
                  if (tracksInitialLoading) return null;
                  if (tracksLoading) {
                    return <div className="item itemloading">Loading...</div>;
                  }
                  if (tracksError) {
                    return <div className="item trackserror">{tracksError}</div>;
                  }
                  if (!hasMoreTracks) {
                    return <div className="item hasmoretracks">No more tracks available.</div>;
                  }
                  return null; // No footer if none of the states apply
                }
              }}
              /* components={{ Scroller: CustomScroller }} */
              itemContent={(index, item) => {
                /* console.log('index: ', index) */
                if (!item) return null; // Handle empty items

                return (
                  <Item
                    type="files"
                    key={`${item.track_id}:${index}`}
                    divId={`${item.track_id}--item-div`}
                    className={
                      selectedFile === index && state.activeList === 'tracklistActive'
                        ? 'item active'
                        : 'item'
                    }
                    isSelected={selectedFile === index}
                    showSelectionPlay={
                      selectedFile === index && state.activeList !== 'tracklistActive'
                    }
                    track={item}
                    href={item.track_id}
                    id={item.track_id}
                    like={item.like}
                    audiofile={item.audiotrack}
                    data-val={index}
                    artist={item.performers ? item.performers : 'not available'}
                    title={item.title ? item.title : item.audiotrack}
                    album={item.album ? item.album : 'not available'}
                    genre={item.genres ? item.genres : 'not available'}
                    codecs={item.codecs ? item.codecs : 'not available'}
                    bitrate={item.audioBitrate ? item.audioBitrate : 'not available'}
                    samplerate={item.audioSampleRate ? item.audioSampleRate : 'not available'}
                  />
                );
              }}
            />
            {/* </Profiler> */}
          </div>
        </>
        <>
          <div className={state.listType === 'albums' ? 'albums' : 'albums-list-hidden'}>
            {state.listType === 'albums' && state.library && (
              <RememberedList
                key={albumViewKey}
                memory={albumSnapshot}
                memoryKey={albumViewKey}
                targetIndex={returnAlbumIndex}
                targetTrackId={returnTrackId}
                onRestore={() => {
                  if (returnAlbum) {
                    setExpandedAlbums((previous) =>
                      previous.includes(returnAlbum.fullpath)
                        ? previous
                        : [...previous, returnAlbum.fullpath]
                    );
                  }
                }}
                computeItemKey={(_index, album) => album.id}
                data={state.albums}
                className="albums-list" /*  */
                style={{ height: `${contSize.height}px` }}
                totalCount={state.albums.length}
                endReached={loadMoreAlbums}
                components={{
                  Footer: () => {
                    if (albumsInitialLoading) return null;
                    if (albumsLoading) {
                      return <div className="item itemloading">Loading...</div>;
                    }
                    if (albumsError) {
                      return <div className="item trackserror">{albumsError}</div>;
                    }
                    if (!hasMoreAlbums) {
                      return <div className="item hasmoretracks">No more results.</div>;
                    }
                    return null;
                  }
                }}
                itemContent={(index, item) => {
                  return (
                    <AlbumListItem
                      album={item}
                      trackCache={albumTrackCache}
                      expanded={active && expandedAlbums.includes(item.fullpath)}
                      onToggle={() => handleAlbumTracksRequest(item.fullpath)}
                      key={item.id}
                      id={item.id}
                      className={`item${playingAlbum === item && state.activeList === 'albumTracksActive' ? ' album-playing' : ''}${selectedAlbumPath === item.fullpath && playingAlbum === item ? ' album-selected' : ''}`}
                      isSelected={selectedAlbumPath === item.fullpath}
                      isPlayingAlbum={
                        playingAlbum === item && state.activeList === 'albumTracksActive'
                      }
                      href="http://"
                      val={index}
                      foldername={item.foldername}
                      term={item.fullpath}
                      fullpath={item.fullpath}
                    />
                  );
                }}
              />
            )}
          </div>
        </>
        <>
          <div
            className={state.listType === 'playlist' ? 'playlist' : 'playlist-list-hidden'}
            data-music-drop={state.listType === 'playlist' ? 'playlist' : undefined}
            aria-busy={playlistLoading}
          >
            {!state.playlistTracks.length && !playlistLoading && (
              <div className="playlist-empty">No current playlist</div>
            )}
            {playlistLoading && (
              <div
                className={`playlist-loading${playlistProgress ? ' playlist-loading--progress' : ''}`}
                role="status"
              >
                <span aria-hidden="true">
                  <Loader />
                </span>
                <span>Loading playlist…</span>
                <span className="playlist-loading-detail">
                  {playlistProgress
                    ? `${playlistProgress.checked.toLocaleString()} of ${playlistProgress.total.toLocaleString()} checked`
                    : 'Checking music files'}
                </span>
              </div>
            )}
            <Virtuoso
              ref={playlistRef}
              data={state.playlistTracks}
              className="playlist-list"
              totalCount={state.playlistTracks.length}
              style={{
                height: `${Math.max(0, contSize.height - (playlistLoading && playlistProgress ? 36 : 0))}px`
              }}
              itemContent={(index, item) => {
                return (
                  <Item
                    type="playlist"
                    reorder={playlistReorder}
                    key={`${item.track_id}:${index}`}
                    divId={`${item.track_id}--item-div`}
                    className={
                      selectedPlaylistTrack === index && state.activeList === 'playlistActive'
                        ? 'item active'
                        : 'item'
                    }
                    isSelected={selectedPlaylistTrack === index}
                    showSelectionPlay={
                      selectedPlaylistTrack === index && state.activeList !== 'playlistActive'
                    }
                    track={item}
                    href={item.track_id}
                    id={item.track_id}
                    like={item.like}
                    audiofile={item.audiotrack}
                    data-val={index}
                    artist={item.performers ? item.performers : 'not available'}
                    title={item.title ? item.title : item.audiotrack}
                    album={item.album ? item.album : 'not available'}
                  />
                );
              }}
            />
          </div>
        </>
      </div>
    </div>
  );
};

export default InfiniteList;
