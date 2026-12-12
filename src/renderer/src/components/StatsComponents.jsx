import { useState, useEffect, useMemo } from 'react';
import List from './List';
import SearchLoading from './SearchLoading';
import { openChildWindow } from './ChildWindows/openChildWindow';
import { useTotalTracksStat, useTopHundredArtistsStat, useGenres } from '../hooks/useDb';
import useIpcEvent from '../hooks/useIpcEvent';

const initTable = /* async */ (type, data = null) => {
  const name = 'table-data';
  return openChildWindow(name, type, data);
};

const tableStatus = async () => {
  try {
    const openTable = await window.ipcApi.checkForOpenTable('table-data');
    if (openTable) {
      window.ipcApi.clearTable();

      return true;
    }
  } catch (e) {
    console.error(e); // Added console.error for better debugging of caught errors
    return false; // Returning false instead of e.message for consistency
  }
  return false;
};

export const TotalMedia = ({ revision = 0 }) => {
  const [totalTracks, setTotalTracks] = useState();
  useTotalTracksStat(setTotalTracks, revision);
  return (
    <>
      {totalTracks ? (
        <div className="stats--totalmedia">
          <h1>{totalTracks.tracks} tracks</h1>
          <h3> in </h3>
          <h1>{totalTracks.albums} albums</h1>
        </div>
      ) : (
        <p>Loading...</p>
      )}
    </>
  );
};

/**
 * Loads track data based on type (genre/artist/album)
 *
 * @param {'genre' | 'artist' | 'album' | 'root'} type - The kind of track category
 * @param {string|null} value - The selected genre/artist/album value
 * @param {(value: null) => void} reset - Setter to clear the selection
 */

const tableMap = {
  genre: 'genre-tracks',
  artist: 'artist-tracks',
  album: 'album-tracks',
  root: 'root-tracks'
};

const loadedMsgMap = {
  genre: 'genre-tracks-loaded',
  artist: 'artist-tracks-loaded',
  album: 'album-tracks-loaded',
  root: 'root-tracks-loaded'
};
const useTrackLoader = (type, value, reset) => {
  console.log('type: ', type, 'value: ', value);
  useEffect(() => {
    if (!value) return;

    const tableName = tableMap[type];
    const loadTracks = async () => {
      try {
        const tableStat = await tableStatus();
        if (!tableStat) {
          await initTable(tableName);
        }

        window.ipcApi.clearTable();
        window.ipcApi.getTracksByCategory({ listType: tableName, value });
        /*    setTimeout(
          () => window.ipcApi.invoke('get-tracks-by-category', { listType: tableName, value }),
          0
        ); */ // generic IPC sender
      } catch (error) {
        console.error(`Error loading ${type} tracks:`, error);
      }
    };

    loadTracks();
  }, [type, value]);

  useIpcEvent('tracks-loaded', (msg) => {
    if (msg === loadedMsgMap[type]) {
      reset(null);
    }
  });
};

export const TopHundredArtists = ({ dimensions, revision = 0 }) => {
  const { topHundredArtists, loading, error } = useTopHundredArtistsStat(revision);
  const [selectedArtist, setSelectedArtist] = useState(null);

  /* console.log('artistsList: ', artistsList); */
  useTrackLoader('artist', selectedArtist, setSelectedArtist);

  const handleArtistClick = (e) => {
    const selected = e.target.id;
    if (selected) {
      setSelectedArtist(selected);
    }
  };

  return (
    <div className="stats-category-list" aria-busy={loading}>
      <SearchLoading loading={loading} requestKey={revision} label="Loading artists…" />
      {error && <p role="alert">{error}</p>}
      <List
        data={topHundredArtists}
        height="100%" // Specify the desired height of the list
        width="100%"
        className="stats--list"
        onClick={handleArtistClick}
        stat="stat-artists"
        dimensions={dimensions}
        tableStatus={tableStatus}
        initTable={initTable}
        amountLoaded={topHundredArtists.length}
      />
    </div>
  );
};

export const Genres = ({ dimensions, revision = 0 }) => {
  const [genres, setGenres] = useState([]);
  const [selectedGenre, setSelectedGenre] = useState(null);
  const { loading, error } = useGenres(setGenres, revision);
  //useGenre(genre, setGenre);
  useTrackLoader('genre', selectedGenre, setSelectedGenre);

  const handleGenreClick = (e) => {
    const selected = e.target.id;
    if (selected) {
      setSelectedGenre(selected);
    }
  };

  const genresSorted = useMemo(() => {
    return genres
      .slice()
      .sort((a, b) =>
        a.genre_display.localeCompare(b.genre_display, undefined, { sensitivity: 'base' })
      );
  }, [genres]);

  return (
    <div className="stats-category-list" aria-busy={loading}>
      <SearchLoading loading={loading} requestKey={revision} label="Loading genres…" />
      {error && <p role="alert">{error}</p>}
      <List
        height="100%"
        width="100%"
        className="stats--list"
        data={genresSorted}
        onClick={handleGenreClick}
        stat="stat-genres"
        dimensions={dimensions}
        tableStatus={tableStatus}
        initTable={initTable}
        amountLoaded={genres.length}
      />
    </div>
  );
};

export const AlbumsByRoot = ({ albums, amountLoaded, dimensions }) => {
  const [selectedAlbum, setSelectedAlbum] = useState(null);

  //useAlbum(album, setAlbum);
  useTrackLoader('album', selectedAlbum, setSelectedAlbum);

  const handleAlbumClick = async (e) => {
    const selected = e.target.id;
    if (selected) {
      setSelectedAlbum(e.target.id);
    }
  };

  const albumsSorted = useMemo(() => {
    return albums
      .slice()
      .sort((a, b) => a.foldername.localeCompare(b.foldername, undefined, { sensitivity: 'base' }));
  }, [albums]);

  return (
    <>
      <List
        data={albumsSorted}
        height="100%"
        width="100%"
        className="stats--list"
        onClick={handleAlbumClick}
        stat="stat-albums"
        amountLoaded={amountLoaded}
        dimensions={dimensions}
        tableStatus={tableStatus}
        initTable={initTable}
      />
    </>
  );
};

export const TracksByRoot = ({ request, onComplete, onError }) => {
  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const open = await tableStatus();
        if (!current) return;
        if (!open) await initTable('root-tracks');
        if (!current) return;
        window.ipcApi.clearTable();
        const result = await window.ipcApi.getTracksByCategory({
          listType: 'root-tracks',
          value: request.root,
          requestId: request.id
        });
        if (!current) return;
        if (!result?.ok)
          throw new Error(result?.message || 'The directory tracks could not be loaded.');
        onComplete(request);
      } catch (error) {
        if (current) onError(request, error.message);
      }
    };
    load();
    return () => {
      current = false;
    };
  }, [request, onComplete, onError]);
  return null;
};
