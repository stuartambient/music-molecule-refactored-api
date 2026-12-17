import { useRef, useState, useEffect, useCallback } from 'react';
import { AudioContext } from './audioContext';
import { PlaybackAudio } from '../../utility/playbackAudio.js';
import { EditorMpvPlayback } from '../../utility/editorMpvPlayback.js';
import { streamingUrl } from '../../../../shared/streamingUrl.js';

export const AudioProvider = ({ children }) => {
  const audioRef = useRef(null);
  if (!audioRef.current) audioRef.current = new PlaybackAudio(new Audio());
  const preview = useRef(null);
  const selecting = useRef(false);
  const selected = useRef(null);
  const request = useRef(0);
  const mounted = useRef(true);
  const failed = useRef(false);
  const [currentTrack, setCurrentTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const [volume, setVolume] = useState(1);

  const reportError = (failure) => {
    failed.current = true;
    setIsPlaying(false);
    setIsPaused(false);
    setDuration(0);
    setElapsed(0);
    setError(
      failure?.message
        ? `Preview failed: ${failure.message}`
        : 'This track could not be previewed. Check that the file is available and supported.'
    );
  };
  const start = () => {
    const token = ++request.current;
    try {
      Promise.resolve(audioRef.current.play()).catch((error) => {
        if (mounted.current && token === request.current && error?.name !== 'AbortError')
          reportError();
      });
    } catch {
      if (mounted.current && token === request.current) reportError();
    }
  };
  const playTrack = async (track) => {
    const audio = audioRef.current;
    if (selected.current === track && selecting.current) {
      stopTrack();
      return;
    }
    if (selected.current !== track || failed.current) {
      const token = ++request.current;
      selecting.current = true;
      audio.pause();
      preview.current?.dispose();
      preview.current = null;
      audio.useTransport(null);
      audio.removeAttribute('src');
      audio.load();
      selected.current = track;
      failed.current = false;
      setCurrentTrack(track);
      setIsPaused(false);
      setElapsed(0);
      setDuration(0);
      setError('');
      try {
        const preferences = (await window.tagEditApi?.getPreferences?.()) || {};
        if (!mounted.current || token !== request.current) return;
        selecting.current = false;
        if (preferences.playbackBackend === 'mpv') {
          preview.current = new EditorMpvPlayback(track, audio.volume, window.tagEditApi);
          audio.useTransport(preview.current);
        } else audio.src = streamingUrl(track);
        start();
      } catch (error) {
        if (mounted.current && token === request.current) {
          selecting.current = false;
          reportError(error);
        }
      }
    } else if (audio.paused || audio.ended) {
      if (audio.ended) {
        audio.currentTime = 0;
        setElapsed(0);
      }
      start();
    } else {
      request.current++;
      audio.pause();
    }
  };
  const togglePlayback = () => {
    if (selected.current) playTrack(selected.current);
  };
  const stopTrack = useCallback(() => {
    const audio = audioRef.current;
    request.current++;
    selected.current = null;
    selecting.current = false;
    failed.current = false;
    audio.pause();
    preview.current?.dispose();
    preview.current = null;
    audio.useTransport(null);
    audio.removeAttribute('src');
    audio.load();
    setCurrentTrack(null);
    setIsPaused(false);
    setIsPlaying(false);
    setElapsed(0);
    setDuration(0);
    setError('');
  }, []);
  const stopRemovedTracks = useCallback(
    (paths, platform) => {
      const normalize = (file) =>
        platform === 'win32' ? file.replaceAll('\\', '/').toLowerCase() : file;
      if (selected.current && paths.some((file) => normalize(file) === normalize(selected.current)))
        stopTrack();
    },
    [stopTrack]
  );
  const seekTo = (position) => {
    const audio = audioRef.current;
    if (
      !selected.current ||
      !Number.isFinite(audio.duration) ||
      audio.duration <= 0 ||
      !Number.isFinite(position)
    )
      return;
    try {
      const next = Math.max(0, Math.min(position, audio.duration));
      audio.currentTime = next;
      setElapsed(next);
    } catch {
      setError('This preview could not seek to that position. Try again after it loads.');
    }
  };
  const changeVolume = (next) => {
    if (!Number.isFinite(next)) return;
    const value = Math.max(0, Math.min(1, next));
    audioRef.current.volume = value;
    setVolume(value);
  };

  useEffect(() => {
    mounted.current = true;
    const audio = audioRef.current;
    audio.useTransport(null);
    const syncTiming = () => {
      setDuration(Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0);
      setElapsed(Number.isFinite(audio.currentTime) ? Math.max(0, audio.currentTime) : 0);
    };
    const onPlay = () => {
      if (selected.current) {
        setIsPlaying(true);
        setIsPaused(false);
      }
    };
    const onPause = () => {
      setIsPlaying(false);
      setIsPaused(
        Boolean(selected.current && !audio.ended && !failed.current && !selecting.current)
      );
    };
    const onEnded = () => {
      if (audio.ended) {
        setIsPaused(false);
        setIsPlaying(false);
        syncTiming();
      }
    };
    const onError = () => {
      if (selected.current && audio.error) reportError(audio.error);
    };
    const onVolume = () => setVolume(audio.volume);
    const listeners = {
      loadedmetadata: syncTiming,
      durationchange: syncTiming,
      timeupdate: syncTiming,
      seeking: syncTiming,
      seeked: syncTiming,
      emptied: syncTiming,
      play: onPlay,
      pause: onPause,
      ended: onEnded,
      error: onError,
      volumechange: onVolume
    };
    for (const [event, listener] of Object.entries(listeners))
      audio.addEventListener(event, listener);
    const reset = () => stopTrack();
    window.addEventListener('resetAudio', reset);
    return () => {
      mounted.current = false;
      window.removeEventListener('resetAudio', reset);
      for (const [event, listener] of Object.entries(listeners))
        audio.removeEventListener(event, listener);
      // Invalidate the latest asynchronous selection, including StrictMode cleanup.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      request.current++;
      preview.current?.dispose();
      preview.current = null;
      audio.useTransport(null);
      audio.dispose();
      audio.nativeAudio.pause();
      audio.nativeAudio.removeAttribute('src');
      audio.nativeAudio.load();
    };
  }, [stopTrack]);

  return (
    <AudioContext.Provider
      value={{
        currentTrack,
        isPlaying,
        isPaused,
        elapsed,
        duration,
        error,
        playTrack,
        togglePlayback,
        stopTrack,
        stopRemovedTracks,
        seekTo,
        volume,
        changeVolume
      }}
    >
      {children}
    </AudioContext.Provider>
  );
};
