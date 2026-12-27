/* import { is } from '@electron-toolkit/utils'; */
import { useState, useEffect, useRef } from 'react';
import useLibraryPages from './useLibraryPages';
import { requestMusicTracks } from '../utility/musicRequests';
import { sortAlbumTracks } from '../utility/albumTrackOrder';

const useTracks = (
  page,
  term,
  sort,
  resetKey,
  state,
  dispatch,
  shuffle,
  searchField = 'metadata',
  active = true,
  surfaceEpoch = 0
) => {
  const result = useLibraryPages(
    'tracks',
    page,
    term,
    sort,
    resetKey,
    dispatch,
    state.tracksRevision || 0,
    shuffle,
    'not-requested',
    searchField,
    active,
    surfaceEpoch
  );
  return {
    tracksLoading: result.loading,
    tracksInitialLoading: result.initialLoading,
    tracksRequestKey: result.requestKey,
    tracksError: result.error,
    hasMoreTracks: result.hasMore,
    tracksShuffle: shuffle,
    resetKey
  };
};
const useAlbums = (
  page,
  term,
  sort,
  resetKey,
  dispatch,
  revision = 0,
  active = true,
  surfaceEpoch = 0
) => {
  const result = useLibraryPages(
    'albums',
    page,
    term,
    sort,
    resetKey,
    dispatch,
    revision,
    false,
    'not-requested',
    'metadata',
    active,
    surfaceEpoch
  );
  return {
    albumsLoading: result.loading,
    albumsInitialLoading: result.initialLoading,
    albumsRequestKey: result.requestKey,
    albumsError: result.error,
    hasMoreAlbums: result.hasMore
  };
};

const useAlbumTracks = (pattern, dispatch, cache) => {
  const [albumTracks, setAlbumTracks] = useState(() => cache?.get(pattern) || []);
  const [error, setError] = useState([]);

  useEffect(() => {
    // Virtualized rows and the Albums tab remount without the user reopening an album.
    if (pattern && cache?.has(pattern)) {
      setAlbumTracks(cache.get(pattern));
      return;
    }
    let subscribed = true;
    const loadAlbumTracks = async () => {
      try {
        setAlbumTracks([]);
        const albumTracksRequest = await requestMusicTracks(
          'prepare-music-tracks',
          [{ album: pattern, inspect: true }],
          dispatch,
          'Album availability',
          () => subscribed,
          true
        );
        if (albumTracksRequest && subscribed) {
          const sorted = sortAlbumTracks(albumTracksRequest);
          cache?.set(pattern, sorted);
          setAlbumTracks(sorted);
        }
      } catch (err) {
        if (subscribed) {
          console.error('Error loading album tracks:', err);
          setError(err.message || 'An error occurred while fetching album tracks.');
        }
      }
    };

    if (pattern) {
      loadAlbumTracks();
    }
    return () => (subscribed = false);
  }, [pattern, dispatch, cache]);
  return { albumTracks, setAlbumTracks, error };
};

const useTopHundredArtistsStat = (revision = 0) => {
  const [topHundredArtists, setTopHundredArtists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  useEffect(() => {
    let subscribed = true;
    setLoading(true);
    setError(null);
    const load = async () => {
      try {
        const artists = await window.ipcApi.artistsByNumTracks();
        if (subscribed) setTopHundredArtists(artists || []);
      } catch (error) {
        if (subscribed) setError(error.message || 'Could not load artists.');
      } finally {
        if (subscribed) setLoading(false);
      }
    };
    load();
    return () => (subscribed = false);
  }, [revision]);
  return { topHundredArtists, loading, error };
};

const useGenres = (setGenres, revision = 0) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  useEffect(() => {
    let subscribed = true;
    setLoading(true);
    setError(null);
    const load = async () => {
      try {
        const genres = await window.ipcApi.genresStat();
        if (subscribed) setGenres(genres || []);
      } catch (error) {
        if (subscribed) setError(error.message || 'Could not load genres.');
      } finally {
        if (subscribed) setLoading(false);
      }
    };
    load();
    return () => (subscribed = false);
  }, [setGenres, revision]);
  return { loading, error };
};

const useAllAlbumsCovers = (
  page,
  term,
  sort,
  missing,
  dispatch,
  _length,
  revision = 0,
  searchField = 'metadata'
) => {
  const result = useLibraryPages(
    'covers',
    page,
    term,
    sort,
    '',
    dispatch,
    revision,
    false,
    missing,
    searchField
  );
  return {
    coversLoading: result.loading,
    coversInitialLoading: result.initialLoading,
    coversRequestKey: result.requestKey,
    coversError: result.error,
    hasMoreCovers: result.hasMore
  };
};

const usePlaylistDialog = (
  req,
  playlistTracks,
  dispatch,
  setPlaylistReq,
  playlistOrigin,
  active = true
) => {
  const origin = useRef(playlistOrigin);
  origin.current = playlistOrigin;
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [playlistProgress, setPlaylistProgress] = useState(null);
  const currentPlaylist = useRef(playlistTracks);
  currentPlaylist.current = playlistTracks;
  useEffect(() => {
    if (!active) {
      setPlaylistReq('');
      setPlaylistLoading(false);
      setPlaylistProgress(null);
      return;
    }
    let isSubscribed = true;
    let expectedPlaylist = currentPlaylist.current;
    let loaded = [];
    const liked = req === 'playlist-liked';
    if (liked && origin.current === 'liked') {
      setPlaylistReq('');
      return;
    }

    const openplaylist = async () => {
      setPlaylistLoading(true);
      setPlaylistProgress(null);
      try {
        const openpl = await requestMusicTracks(
          liked ? 'load-liked-tracks' : 'open-playlist',
          [],
          dispatch,
          liked ? 'Liked tracks' : 'Open Playlist',
          () => isSubscribed && currentPlaylist.current === expectedPlaylist,
          false,
          (progress) => {
            setPlaylistProgress({ checked: progress.checked, total: progress.total });
            if (!progress.tracks.length) return;
            const replacingPlayback = !loaded.length;
            loaded = [...loaded, ...progress.tracks];
            expectedPlaylist = loaded;
            currentPlaylist.current = loaded;
            dispatch({
              type: liked ? 'load-liked-playlist' : 'load-playlist',
              playlistTracks: loaded,
              replacePlayback: !liked && replacingPlayback,
              partial: true
            });
          }
        );
        if (isSubscribed) {
          if (!openpl?.length) {
            if (loaded.length && currentPlaylist.current === expectedPlaylist) {
              dispatch({
                type: liked ? 'load-liked-playlist' : 'load-playlist',
                playlistTracks: loaded,
                partial: liked && !openpl,
                replacePlayback: false
              });
            }
            setPlaylistReq('');
          } else {
            dispatch({
              type: liked ? 'load-liked-playlist' : 'load-playlist',
              playlistTracks: openpl,
              replacePlayback: !liked && !loaded.length
            });
            setPlaylistReq('');
          }
        }
      } catch (e) {
        console.log(e.message);
        if (isSubscribed) setPlaylistReq('');
      } finally {
        if (isSubscribed) setPlaylistLoading(false);
      }
    };

    const saveplaylist = async () => {
      try {
        const savepl = await window.ipcApi.savePlaylist(currentPlaylist.current);
        if (isSubscribed) {
          if (savepl === 'action cancelled') {
            setPlaylistReq('');
          } else {
            /* console.log(savepl); */
            setPlaylistReq(''); // Clear request after handling
          }
        }
      } catch (e) {
        console.log(e.message);
      }
    };

    if (req === 'playlist-open' || req === 'playlist-liked') {
      openplaylist();
    } else {
      setPlaylistLoading(false);
      if (req === 'playlist-save') saveplaylist();
    }

    return () => {
      isSubscribed = false; // Cleanup when component unmounts
    };
  }, [req, dispatch, setPlaylistReq, active]);
  return { playlistLoading, playlistProgress };
};

const useDistinctDirectories = (setDirectories, revision = 0) => {
  useEffect(() => {
    let subscribed = true;
    const getDistinctDirectories = async () => {
      const myDirectories = await window.ipcApi.distinctDirectories();
      if (myDirectories && subscribed) {
        setDirectories(myDirectories);
      }
    };
    if (subscribed) {
      getDistinctDirectories();
    }
    return () => (subscribed = false);
  }, [setDirectories, revision]);
};

const useTotalTracksStat = (setTotalTracks, revision = 0) => {
  const [error, setError] = useState(null);

  useEffect(() => {
    let isSubscribed = true;

    const getTotalTracks = async () => {
      try {
        const totalTracksRequest = await window.ipcApi.totalTracksStat();
        if (totalTracksRequest && isSubscribed) {
          setTotalTracks(totalTracksRequest);
        }
      } catch (err) {
        if (isSubscribed) {
          console.error('Error fetching total tracks stat:', err);
          setError(err.message || 'An error occurred while fetching total tracks.');
        }
      }
    };

    getTotalTracks();

    return () => {
      isSubscribed = false;
    };
  }, [setTotalTracks, revision]);

  return { error };
};

export {
  useTracks,
  useAlbums,
  useAlbumTracks,
  useTopHundredArtistsStat,
  useGenres,
  usePlaylistDialog,
  useAllAlbumsCovers,
  useDistinctDirectories,
  useTotalTracksStat
};
