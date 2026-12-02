import { useEffect, useRef, useState } from 'react';
import {
  FaStepBackward,
  FaStepForward,
  FaPlay,
  FaPause,
  FaStop,
  FaVolumeMute,
  FaVolumeUp,
  FaHeart
} from 'react-icons/fa';
import TrayTrackText from './TrayTrackText';
import { normalizeMainTheme } from '../../../shared/themePreferences.js';
import '../appstyles/mainThemes.css';
import '../style/TrayPopup.css';

export default function TrayPopup() {
  const [state, setState] = useState({ status: 'idle', title: '', artist: '', volume: 1 });
  const [error, setError] = useState(false);
  const pointer = useRef({ inside: false, dragging: false });
  useEffect(() => {
    let current = true,
      received = false;
    const remove = window.trayApi.on('tray-playback-state', (value) => {
      received = true;
      if (current) {
        setState(value);
        setError(false);
      }
    });
    window.trayApi
      .getTrayPlayback()
      .then((value) => {
        if (current && !received) setState(value);
      })
      .catch(() => {
        if (current) setError(true);
      });
    return () => {
      current = false;
      remove();
    };
  }, []);
  useEffect(() => {
    document.documentElement.className = normalizeMainTheme(state.theme);
  }, [state.theme]);
  const hover = () =>
    window.trayApi.trayPopupHover(pointer.current.inside || pointer.current.dragging);
  const send = (operation, value) =>
    window.trayApi.trayPlaybackCommand({
      operation,
      request: state.request || 0,
      trackId: state.trackId || '',
      ...(value === undefined ? {} : { value })
    });
  const active = state.status !== 'idle' && !!state.title;
  const playing = active && state.status === 'playing';
  const volume = Math.round((state.volume ?? 1) * 100);
  return (
    <section
      className={`tray-popup status-${state.status}`}
      aria-label="Music Molecule playback"
      onPointerEnter={() => {
        pointer.current.inside = true;
        hover();
      }}
      onPointerLeave={() => {
        pointer.current.inside = false;
        hover();
      }}
      onPointerDown={() => {
        pointer.current.dragging = true;
        hover();
      }}
      onPointerUp={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        pointer.current.dragging = false;
        pointer.current.inside =
          event.clientX >= bounds.left &&
          event.clientX < bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY < bounds.bottom;
        hover();
      }}
      onPointerCancel={() => {
        pointer.current.dragging = false;
        pointer.current.inside = false;
        hover();
      }}
    >
      <header>
        <span className="tray-brand">music molecule</span>
        <span className="tray-status">
          {error
            ? 'Unavailable'
            : {
                playing: 'Playing',
                paused: 'Paused',
                finished: 'Finished',
                error: 'Playback failed',
                idle: 'Ready to play'
              }[state.status]}
        </span>
      </header>
      <TrayTrackText as="h1">{state.title || 'No current track'}</TrayTrackText>
      <TrayTrackText className="tray-artist">
        {state.artist || (active ? 'Unknown artist' : 'Choose music in the player')}
      </TrayTrackText>
      <div className="tray-controls">
        <button
          className="tray-like"
          aria-label={state.isLiked ? 'Unlike track' : 'Like track'}
          aria-pressed={!!state.isLiked}
          title={
            !state.canLike && active
              ? 'Add this track to the catalog to like it'
              : state.isLiked
                ? 'Unlike track'
                : 'Like track'
          }
          disabled={!active || !state.canLike}
          onClick={() => send('toggle-like')}
        >
          <FaHeart />
        </button>
        <button
          aria-label="Previous track"
          title="Previous track"
          disabled={!state.canPrevious}
          onClick={() => send('previous')}
        >
          <FaStepBackward />
        </button>
        <button aria-label="Stop" title="Stop" disabled={!active} onClick={() => send('stop')}>
          <FaStop />
        </button>
        <button
          className="tray-play"
          aria-label={playing ? 'Pause' : state.status === 'error' ? 'Retry playback' : 'Play'}
          title={playing ? 'Pause' : 'Play'}
          disabled={!active}
          onClick={() => send('toggle-play')}
        >
          {playing ? <FaPause /> : <FaPlay />}
        </button>
        <button
          aria-label="Next track"
          title="Next track"
          disabled={!state.canNext}
          onClick={() => send('next')}
        >
          <FaStepForward />
        </button>
      </div>
      <div className="tray-volume">
        <button
          aria-label={volume ? 'Mute' : 'Unmute'}
          title={volume ? 'Mute' : 'Unmute'}
          onClick={() => send('mute')}
        >
          {volume ? <FaVolumeUp /> : <FaVolumeMute />}
        </button>
        <input
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          aria-label="Volume"
          style={{ '--tray-volume': `${volume}%` }}
          type="range"
          min="0"
          max="100"
          step="1"
          value={volume}
          onChange={(event) => {
            const value = Number(event.target.value) / 100;
            setState((previous) => ({ ...previous, volume: value }));
            send('volume', value);
          }}
        />
        <output>{volume}%</output>
      </div>
    </section>
  );
}
