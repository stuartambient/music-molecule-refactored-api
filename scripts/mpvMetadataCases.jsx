/* global window, document */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AudioPlayerProvider } from '../src/renderer/src/AudioPlayerProvider.jsx';
import { useAudioPlayer } from '../src/renderer/src/mainAudioContext.js';
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
export async function testMpvMetadataRefresh() {
  const previous = window.ipcApi,
    listeners = new Map();
  let state,
    dispatch,
    config,
    loads = 0,
    queueUpdates = 0,
    stops = 0;
  window.ipcApi = {
    getRoots: async () => [],
    getPreferences: async () => ({ playbackBackend: 'mpv' }),
    getCover: async () => new Uint8Array([1]),
    isLiked: async () => ({ like: 0 }),
    updateTrayPlayback: () => {},
    on: (event, handler) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(handler);
      return () => listeners.get(event).delete(handler);
    },
    mpvLoad: async (value) => {
      loads++;
      config = value;
      return { ok: true };
    },
    mpvControl: async () => ({ ok: true }),
    mpvStop: async () => {
      stops++;
      return { ok: true };
    },
    mpvUpdateQueue: async () => {
      queueUpdates++;
      return { ok: true };
    }
  };
  function Probe() {
    const value = useAudioPlayer();
    state = value.state;
    dispatch = value.dispatch;
    return null;
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <AudioPlayerProvider>
          <Probe />
        </AudioPlayerProvider>
      )
    );
    assert(state.playbackBackend === 'mpv', 'mpv preference not restored');
    const track = { track_id: 'live', audiotrack: 'C:/Fixture/current.flac', title: 'Before' };
    await act(async () => {
      dispatch({ type: 'load-playlist', playlistTracks: [track] });
      dispatch({
        type: 'select-track',
        track,
        index: 0,
        list: 'playlistActive',
        queue: [track],
        play: true
      });
    });
    assert(loads === 1, 'Initial mpv session missing');
    await act(async () => {
      for (const handler of listeners.get('mpv-state'))
        handler({
          sessionId: config.sessionId,
          trackId: 'live',
          index: 0,
          ready: true,
          duration: 200,
          position: 31,
          paused: false,
          volume: 1,
          ended: false
        });
    });
    const transport = state.audioRef.current.transport,
      request = state.playbackRequest;
    const updated = {
      ...track,
      title: 'After',
      performers: 'New artist',
      album: 'New album',
      pictures: 1
    };
    await act(async () => {
      for (const handler of listeners.get('catalog-tracks-updated')) handler([updated]);
    });
    assert(
      state.title === 'After' && state.artist === 'New artist' && state.album === 'New album',
      'Live mpv metadata missing'
    );
    assert(
      state.audioRef.current.transport === transport &&
        state.playbackRequest === request &&
        transport.currentTime === 31 &&
        !state.pause,
      'Live metadata replaced mpv playback'
    );
    assert(
      loads === 1 && queueUpdates === 0 && transport.queue[0].title === 'After',
      'Tag refresh rebuilt mpv queue or retained stale metadata'
    );
    await act(async () => dispatch({ type: 'pauseplay' }));
    await act(async () => {
      for (const handler of listeners.get('catalog-tracks-updated'))
        handler([{ ...updated, title: 'After paused' }]);
    });
    assert(
      state.pause && loads === 1 && transport.currentTime === 31,
      'Paused mpv refresh resumed or restarted'
    );
  } finally {
    await act(async () => root.unmount());
    host.remove();
    window.ipcApi = previous;
  }
  assert(stops === 1, 'mpv session cleanup changed');
  assert(
    [...listeners.values()].every((value) => value.size === 0),
    'Player IPC listeners leaked'
  );
  return 'PASS mpv live metadata and artwork refresh preserve transport, queue, position and paused state';
}
