import { useState, useEffect, useRef, useCallback } from 'react';
import { useAudioPlayer } from '../mainAudioContext';
import {
  TotalMedia,
  TopHundredArtists,
  Genres,
  AlbumsByRoot,
  TracksByRoot
} from './StatsComponents';
import { useDistinctDirectories } from '../hooks/useDb';
import useIpcEvent from '../hooks/useIpcEvent';
import '../style/Stats.css';

const categoryHelp = {
  topArtists: 'Artists come from the Performers tag stored in your catalog.',
  genres: 'Browse all genre values stored in your catalog. These come from the Genres tag.',
  directories: 'Browse by file location — drive and folders — independently of tags.'
};

const Stats = ({ visible = true }) => {
  const { state /* dispatch */ } = useAudioPlayer();
  const [statReq, setStatReq] = useState('totalmedia');
  const [revision, setRevision] = useState(0);
  const [catalogRevision, setCatalogRevision] = useState(0);
  const [isSubmenuOpen, setIsSubmenuOpen] = useState(false);
  const [directories, setDirectories] = useState([]);
  const [reqDirectories, setReqDirectories] = useState([]);
  const [albumsByRoot, setAlbumsByRoot] = useState([]);
  const [selectedRoot, setSelectedRoot] = useState(null);
  const [rootLoadError, setRootLoadError] = useState(null);
  const [navRootHighlight, setNavRootHighlight] = useState(null);
  const resultsRef = useRef(null);
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  useDistinctDirectories(setDirectories, revision);

  const handleWindowClosed = () => {
    console.log('handleWindowClosed');
    setSelectedRoot(null);
    setNavRootHighlight(null);
    setRootLoadError(null);
  };

  useIpcEvent('window-closed', handleWindowClosed);

  const handleRefresh = (msg) => {
    if (msg === 'updated-tags') {
      setRevision((value) => value + 1);
    }
  };

  useIpcEvent('updated-tags', handleRefresh);
  useIpcEvent('catalog-changed', () => {
    setRevision((value) => value + 1);
    setCatalogRevision((value) => value + 1);
  });

  useEffect(() => {
    if (isSubmenuOpen && reqDirectories.length > 0) {
      setStatReq('directories');
    } else if (!isSubmenuOpen && reqDirectories.length > 0) {
      setReqDirectories([]);
    } else if (statReq === 'directories' && !isSubmenuOpen) {
      setStatReq('');
    }
  }, [isSubmenuOpen, reqDirectories, statReq]);

  useEffect(() => {
    const observedElement = resultsRef.current;

    if (!observedElement) {
      console.error('Observed element is null or undefined');
      return;
    }

    if (!(observedElement instanceof Element)) {
      console.error('Observed element is not a valid DOM element');
      return;
    }

    const observer = new ResizeObserver((entries) => {
      for (let entry of entries) {
        // Hidden tabs have no layout; retain the virtual list’s last usable size.
        if (!entry.contentRect.width || !entry.contentRect.height) continue;
        setDimensions({
          width: entry.contentRect.width,
          height: entry.contentRect.height
        });
      }
    });

    observer.observe(observedElement);

    // Cleanup function
    return () => {
      observer.unobserve(observedElement);
      observer.disconnect();
    };
  }, []);

  const toggleSubmenu = (event) => {
    if (event.target.id === 'directories' || event.target.id === 'directories-p') {
      if (isSubmenuOpen) {
        setAlbumsByRoot([]);
      }
      setIsSubmenuOpen(!isSubmenuOpen);
    }
    handleStatReq(event);
  };

  // Requery the selected roots together. Late replies cannot restore an unchecked
  // root or replace a newer catalog revision, and the editor selection is untouched.
  useEffect(() => {
    let current = true;
    if (!reqDirectories.length) {
      setAlbumsByRoot([]);
      return;
    }
    Promise.all(reqDirectories.map((root) => window.ipcApi.getAlbumsByRoot(root)))
      .then((results) => {
        if (current) setAlbumsByRoot(results.flat());
      })
      .catch((error) => console.error('Error refreshing directory albums:', error));
    return () => {
      current = false;
    };
  }, [reqDirectories, revision]);

  const handleCheckboxChange = (event, item) => {
    event.stopPropagation();
    if (event.target.checked) {
      setReqDirectories((previous) => (previous.includes(item) ? previous : [...previous, item]));
    } else {
      setReqDirectories((previous) => previous.filter((directory) => directory !== item));
      setAlbumsByRoot((previous) => previous.filter((album) => album.rootlocation !== item));
    }
  };

  const handleStatReq = async (e) => {
    if (e.currentTarget.id !== 'directories' && isSubmenuOpen) {
      setIsSubmenuOpen(false);
      setAlbumsByRoot([]);
    }
    setStatReq(e.currentTarget.id);
  };

  const handleOpenFolder = (e) => {
    const root = e.currentTarget.id;
    setNavRootHighlight(null);
    setRootLoadError(null);
    setSelectedRoot({ root, id: crypto.randomUUID() });
  };

  const handleRootLoaded = useCallback((request) => {
    setNavRootHighlight(request.root);
    setSelectedRoot(null);
  }, []);
  const handleRootLoadError = useCallback((request, message) => {
    setRootLoadError({ root: request.root, message });
    setSelectedRoot(null);
  }, []);

  return (
    <>
      {' '}
      {/* <div className={`stats ${state.mainTheme}`}> */}
      <ul
        className={`stats--nav ${state.mainTheme}`}
        style={visible ? undefined : { display: 'none' }}
      >
        <li
          className={statReq === 'totalmedia' ? 'stat stat-selected' : 'stat'}
          id="totalmedia"
          onClick={handleStatReq}
        >
          <p>Total media</p>
        </li>
        <li
          className={statReq === 'topArtists' ? 'stat stat-selected' : 'stat'}
          id="topArtists"
          title={categoryHelp.topArtists}
          onClick={handleStatReq}
        >
          <p>By Artists</p>
        </li>
        <li
          className={statReq === 'genres' ? 'stat stat-selected' : 'stat'}
          id="genres"
          title={categoryHelp.genres}
          onClick={handleStatReq}
        >
          <p>By Genres</p>
        </li>
        <li className={statReq === 'directories' ? 'stat stat-selected' : 'stat'} id="directories">
          <p
            className="directories-option"
            id="directories"
            title={categoryHelp.directories}
            onClick={toggleSubmenu}
          >
            By Directories
          </p>
        </li>
        {isSubmenuOpen && (
          <ul>
            {directories.map((item) => {
              return (
                <li className="directories" key={item}>
                  <input
                    type="checkbox"
                    id={item}
                    aria-label={`Show albums from ${item}`}
                    title={`Show albums from ${item} in this page`}
                    checked={reqDirectories.includes(item)}
                    onChange={(e) => handleCheckboxChange(e, item)}
                  />
                  <p
                    className={
                      navRootHighlight === item ? 'directory-name root-highlight' : 'directory-name'
                    }
                    id={item}
                    title={`Open tracks from ${item} in the tag editor`}
                    onClick={handleOpenFolder}
                  >
                    {item}
                  </p>
                  {selectedRoot?.root === item && (
                    <span
                      className="directory-loading"
                      role="status"
                      aria-label={`Loading tracks from ${item}`}
                      title="Loading tracks into the tag editor"
                    >
                      <span aria-hidden="true" />
                    </span>
                  )}
                  {rootLoadError?.root === item && (
                    <span
                      className="directory-load-error"
                      role="status"
                      title={rootLoadError.message}
                    >
                      Load failed
                    </span>
                  )}
                  {/*    <span>
                    <FaMeta key={item} id={item} onClick={handleOpenFolder} />
                  </span> */}
                </li>
              );
            })}
          </ul>
        )}
        {/*  </li> */}
        <li>
          Selected Directories:
          {reqDirectories.length > 0 ? (
            <ul>
              {reqDirectories.map((directory) => (
                <li key={directory}>{directory}</li>
              ))}
            </ul>
          ) : (
            <p>No directories selected.</p>
          )}
        </li>
      </ul>
      {/* </div> */}
      <div className="stats--results" style={visible ? undefined : { display: 'none' }}>
        {categoryHelp[statReq] && (
          <div className="stats-category-help" role="note">
            <p>{categoryHelp[statReq]}</p>
            {statReq === 'directories' && (
              <p>
                <strong>Checkbox:</strong> show the root’s albums here. <strong>Root name:</strong>{' '}
                open its tracks in the tag editor.
              </p>
            )}
          </div>
        )}
        <div className="stats--content" ref={resultsRef}>
          {statReq === 'totalmedia' && <TotalMedia revision={catalogRevision} />}
          {statReq === 'genres' && (
            <>
              <Genres dimensions={dimensions} revision={revision} />
            </>
          )}
          {selectedRoot && (
            <TracksByRoot
              request={selectedRoot}
              onComplete={handleRootLoaded}
              onError={handleRootLoadError}
            />
          )}
          {/* {root && <StatsLoader />} */}
          {statReq === 'directories' && albumsByRoot.length > 0 && (
            <>
              <AlbumsByRoot
                albums={albumsByRoot}
                amountLoaded={albumsByRoot.length}
                dimensions={dimensions}
              />
            </>
          )}
          {statReq === 'topArtists' && (
            <>
              <TopHundredArtists dimensions={dimensions} revision={revision} />
            </>
          )}
        </div>
      </div>
    </>
  );
};

export default Stats;

/* 
1- Loader only when window doesn't exits
 1a: send message from windowmanager if not
2- Send message when window is ready to show
 2a - Receive message, close loader
*/
