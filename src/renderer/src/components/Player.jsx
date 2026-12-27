import { useState, useEffect } from 'react';
import { useAudioPlayer } from '../mainAudioContext';
import classNames from 'classnames';
import { FiMaximize2 } from 'react-icons/fi';
import PlayerScrubber from './PlayerScrubber';
import PlayerVolume from './PlayerVolume';
import '../style/Player.css';

const Player = ({ children, onExpandArtwork }) => {
  const { state, dispatch } = useAudioPlayer();
  const [cTime, setCTime] = useState('00:00');
  const hasTrack = !!(state.playbackTrack || state.active);
  //const [mainTheme, setMainTheme] = useState('');

  useEffect(() => {
    if (state.minimalmodeInfo && !state.minimalmode) {
      dispatch({
        type: 'mini-mode-info',
        minimalmodeInfo: false
      });
    }
  }, [state.minimalmodeInfo, state.minimalmode, dispatch]);

  useEffect(() => {
    if (state.duration === '') {
      setCTime('00:00');
    }
  }, [state.duration]);

  const getPlayerClassNames = () => {
    return classNames(`audio-player ${state.mainTheme}`, {
      'audio-player--homepage': state.home,
      'minimal-player': state.minimalmode && !state.library,
      'minimal-player--expanded': state.library && state.minimalmode,
      centered: !state.library && !state.minimalmode && !state.home
    });
  };

  return (
    <div
      data-music-drop="player"
      className={getPlayerClassNames()}
      onMouseDownCapture={(event) => {
        if (state.minimalmode && event.target.closest('.mini-track-info')) event.preventDefault();
      }}
    >
      {state.minimalmode && (
        <button
          type="button"
          className="mini-artwork-toggle"
          draggable={false}
          onDragStart={(event) => event.preventDefault()}
          title={state.minimalmodeInfo ? 'Hide track information' : 'Show track information'}
          aria-label={state.minimalmodeInfo ? 'Hide track information' : 'Show track information'}
          aria-pressed={!!state.minimalmodeInfo}
          aria-disabled={(!state.playbackTrack && !state.active && !state.title) || undefined}
          onClick={() => {
            if (state.playbackTrack || state.active || state.title)
              dispatch({ type: 'mini-mode-info', minimalmodeInfo: !state.minimalmodeInfo });
          }}
        >
          {state.cover && state.cover !== 'not available' ? (
            <img className="mini-artwork" src={state.cover} alt="" draggable={false} />
          ) : hasTrack ? (
            <span className="player-no-artwork mini-no-artwork">No artwork available</span>
          ) : null}
        </button>
      )}
      {state.minimalmode && state.cover && state.cover !== 'not available' && (
        <button
          type="button"
          className="artwork-expand artwork-expand--mini"
          aria-label="Expand album artwork"
          title="Expand album artwork"
          onClick={onExpandArtwork}
        >
          <FiMaximize2 aria-hidden="true" />
        </button>
      )}
      {/*       {!state.minimalmode && !state.home && (
        <div className="title">
          <p className={state.title.length > 35 ? 'title-transform' : 'title-text'}>
            {state.title}
          </p>
        </div>
      )} */}
      {!state.minimalmode && (
        <div className="title">
          <span className="real-time">
            <span className={state.title.length > 20 ? 'title-transform' : 'title-text'}>
              {state.title}
            </span>
          </span>
        </div>
      )}
      {!state.minimalmode && (
        <div className="image player-file-drop">
          {state.cover && state.cover !== 'not available' ? (
            <button
              type="button"
              className="artwork-expand"
              aria-label="Expand album artwork"
              title="Expand album artwork"
              onClick={onExpandArtwork}
            >
              <img src={state.cover} alt="" />
              <FiMaximize2 aria-hidden="true" />
            </button>
          ) : (
            <div className="player-drop-placeholder" aria-hidden={hasTrack ? undefined : true}>
              {hasTrack && <span className="player-no-artwork">No artwork available</span>}
            </div>
          )}
        </div>
      )}
      {!state.minimalmode && (
        <>
          {!state.home ? (
            <div className="metadata">
              {state.artist && (
                <div className="metadata-artist">
                  <span className="label">Artist: </span>
                  <span className="real-time">
                    <span className={state.artist.length > 20 ? 'artist-transform' : 'artist-text'}>
                      {state.artist}
                    </span>
                  </span>
                </div>
              )}
              {state.album && (
                <div className="metadata-album">
                  <span className="label">Album: </span>
                  <span className="real-time">
                    <span className={state.album.length > 25 ? 'album-transform' : 'album-text'}>
                      {state.album}
                    </span>
                  </span>
                </div>
              )}
            </div>
          ) : (
            <>
              {state.artist && (
                <div className="metadata-artist ">
                  <span className="real-time">
                    <span className={state.artist.length > 25 ? 'artist-transform' : 'artist-text'}>
                      {state.artist}
                    </span>
                  </span>
                </div>
              )}
              {state.album && (
                <div className="metadata-album">
                  <span className="real-time">
                    <span className={state.album.length > 25 ? 'album-transform' : 'album-text'}>
                      {state.album}
                    </span>
                  </span>
                </div>
              )}
            </>
          )}
        </>
      )}

      {!state.minimalmode && (
        <div className="time">
          <div className="duration">
            {!state.home && !state.minimalmodeInfo && <span className="label">Duration: </span>}
            <span className="real-time">{state.duration}</span>
          </div>
          <div className="elapsed">
            {!state.home && !state.minimalmodeInfo && <span className="label">Elapsed: </span>}
            <span className="real-time">{cTime}</span>
          </div>
        </div>
      )}
      {!state.minimalmode && (
        <>
          <PlayerVolume />
          <PlayerScrubber cTime={cTime} setCTime={setCTime} />
        </>
      )}
      {state.minimalmode && state.minimalmodeInfo && hasTrack && (
        <div className="mini-track-info">
          <div className="mini-track-title" title={state.title}>
            {state.title || 'Unknown title'}
          </div>
          {state.artist && (
            <div className="mini-track-artist" title={state.artist}>
              {state.artist}
            </div>
          )}
          {state.album && (
            <div className="mini-track-album" title={state.album}>
              {state.album}
            </div>
          )}
          <PlayerVolume />
          <div className="mini-track-time">
            <span aria-label="Elapsed time">{cTime}</span>
            <span aria-label="Duration">{state.duration || '00:00'}</span>
          </div>
          <PlayerScrubber cTime={cTime} setCTime={setCTime} />
        </div>
      )}
      {children}
    </div>
  );
};

export default Player;
