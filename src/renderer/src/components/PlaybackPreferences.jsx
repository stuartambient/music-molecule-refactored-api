import { useEffect, useState, useRef } from 'react';
import { normalizeAudioDevices } from '../../../shared/audioOutput.js';
import useIpcEvent from '../hooks/useIpcEvent';
import { useAudioPlayer } from '../mainAudioContext';
import '../style/PlaybackPreferences.css';

export default function PlaybackPreferences() {
  const { state, dispatch } = useAudioPlayer();
  const [status, setStatus] = useState(null);
  const [reload, setReload] = useState(0);
  const [devices, setDevices] = useState(null);
  const [deviceError, setDeviceError] = useState('');
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [deviceReload, setDeviceReload] = useState(0);
  const device = state.mpvAudioDevice || 'auto';
  const deviceVersion = useRef(0);
  useIpcEvent('mpv-audio-devices-changed', (entries) => {
    deviceVersion.current++;
    setDevices(normalizeAudioDevices(entries));
    setDeviceError('');
  });
  useEffect(() => {
    if (state.playbackBackend !== 'mpv' || !status?.available) return;
    let current = true;
    const version = deviceVersion.current;
    setDeviceLoading(true);
    setDeviceError('');
    Promise.resolve()
      .then(() => window.ipcApi.mpvAudioDevices())
      .then((entries) => {
        if (current && version === deviceVersion.current)
          setDevices(normalizeAudioDevices(entries));
      })
      .catch(() => {
        if (current && version === deviceVersion.current) {
          setDeviceError('Could not list audio outputs. Try refreshing the list.');
          setDevices(normalizeAudioDevices([]));
        }
      })
      .finally(() => {
        if (current) setDeviceLoading(false);
      });
    return () => {
      current = false;
    };
  }, [state.playbackBackend, status?.available, deviceReload]);
  const savedOutputMissing =
    device !== 'auto' && devices && !devices.some((entry) => entry.name === device);
  useEffect(() => {
    let current = true;
    Promise.resolve(window.ipcApi.mpvStatus?.())
      .then((value) => {
        if (current) setStatus(value || { available: false });
      })
      .catch(() => {
        if (current) setStatus({ available: false });
      });
    return () => {
      current = false;
    };
  }, [reload]);
  return (
    <div className="playback-preferences">
      <label htmlFor="playback-backend">Playback engine</label>
      <select
        id="playback-backend"
        value={state.playbackBackend || 'builtin'}
        onChange={(event) =>
          dispatch({ type: 'set-playback-backend', backend: event.target.value })
        }
      >
        <option value="builtin">Built-in player</option>
        <option value="mpv" disabled={!status?.available}>
          mpv (experimental)
        </option>
      </select>
      <p>
        <strong>Choose mpv for broader format support:</strong> WAV (PCM), Ogg Vorbis, Opus, M4A
        (AAC or ALAC), AAC, and APE, as well as MP3 and FLAC. Playback of these additional formats
        through the built-in player is more limited.
      </p>
      {state.playbackBackend === 'mpv' && status?.available && (
        <div className="audio-output-settings">
          <label htmlFor="mpv-audio-output">Audio output</label>
          <div className="audio-output-controls">
            <select
              id="mpv-audio-output"
              value={device}
              disabled={deviceLoading}
              onChange={(event) =>
                dispatch({ type: 'set-mpv-audio-device', device: event.target.value })
              }
            >
              {(devices || normalizeAudioDevices([])).map((entry) => (
                <option key={entry.name} value={entry.name}>
                  {entry.description}
                </option>
              ))}
              {device !== 'auto' && (!devices || savedOutputMissing) && (
                <option value={device} disabled>
                  Saved output (currently unavailable)
                </option>
              )}
            </select>
            <button
              type="button"
              disabled={deviceLoading}
              onClick={() => setDeviceReload((value) => value + 1)}
            >
              Refresh outputs
            </button>
          </div>
          {deviceLoading && <p role="status">Finding audio outputs…</p>}
          {deviceError && <p role="status">{deviceError}</p>}
          {!deviceLoading && !deviceError && savedOutputMissing && (
            <p role="status">
              Your saved output is unavailable. Playback will use System default for now.
            </p>
          )}
          <p>
            Choose where mpv plays audio. System default follows your operating system’s output
            selection.
          </p>
        </div>
      )}
      <p>
        mpv streams large tracks without loading whole songs into memory. The Playlist Gapless
        option controls continuous transitions.
      </p>
      {status && !status.available && (
        <div role="status">
          <p>mpv is not available in this installation.</p>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Check again
          </button>
        </div>
      )}
      {status?.available && <p role="status">mpv is available.</p>}
      <div className="tray-popup-preference">
        <label htmlFor="tray-popup-keep-open">
          <input
            id="tray-popup-keep-open"
            type="checkbox"
            checked={state.trayPopupKeepOpen === true}
            onChange={(event) =>
              dispatch({ type: 'set-tray-popup-keep-open', enabled: event.target.checked })
            }
          />
          Keep tray popup open when minimized
        </label>
        <p>
          Show the popup automatically each time you minimize the player. Restoring the player hides
          it. Hide popup in the tray menu dismisses it until the next minimize.
        </p>
      </div>
    </div>
  );
}
