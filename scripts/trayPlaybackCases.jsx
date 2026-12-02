/* global window, document, Event */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import useTrayPlayback from '../src/renderer/src/hooks/useTrayPlayback.js';
import TrayPopup from '../src/renderer/src/components/TrayPopup.jsx';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const root = createRoot(document.createElement('div'));
const sent = [];
const listeners = new Map();
const dispatched = [];
const dispatch = (action) => dispatched.push(action);
window.ipcApi = {
  updateTrayPlayback: (value) => sent.push(value),
  on: (channel, handler) => {
    listeners.set(channel, handler);
    return () => listeners.delete(channel);
  }
};
export function Fixture({ state }) {
  useTrayPlayback(state, dispatch);
  return null;
}
window.trayTests = (async () => {
  const assert = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const base = {
    active: 'a',
    activeList: 'playlistActive',
    playbackTrack: { title: 'Song', performers: 'Artist', audiotrack: 'F:/a.flac' }
  };
  await act(async () => root.render(<Fixture state={base} />));
  assert(sent.at(-1).title === 'Song' && sent.at(-1).status === 'playing', 'Track not sent');
  await act(async () =>
    root.render(<Fixture state={{ ...base, elapsed: 40, library: false, minimalmode: true }} />)
  );
  assert(sent.length === 1, 'View or time changes resent playback');
  await act(async () => root.render(<Fixture state={{ ...base, pause: true }} />));
  assert(sent.at(-1).status === 'paused', 'Pause missing');
  await act(async () =>
    root.render(
      <Fixture state={{ ...base, playbackTrack: { title: 'Next', audiotrack: 'F:/next.flac' } }} />
    )
  );
  assert(
    sent.at(-1).title === 'Next' && sent.at(-1).artist === '',
    'Next track retained old metadata'
  );
  await act(async () =>
    root.render(
      <Fixture state={{ ...base, listSelections: { playlistActive: { completed: true } } }} />
    )
  );
  assert(sent.at(-1).status === 'finished', 'Completion missing');
  await act(async () => root.render(<Fixture state={{ active: '', playbackTrack: null }} />));
  assert(sent.at(-1).status === 'idle', 'Reset retained old track');
  const audio = { volume: 0.4 };
  const controls = { ...base, playbackRequest: 5, volume: 0.4, audioRef: { current: audio } };
  await act(async () => root.render(<Fixture state={controls} />));
  const command = (operation) =>
    listeners.get('tray-playback-command')({ operation, request: 5, trackId: 'a' });
  command('mute');
  assert(
    audio.volume === 0 && dispatched.at(-1).volume === 0,
    'Mute did not update real transport'
  );
  await act(async () => root.render(<Fixture state={{ ...controls, volume: 0 }} />));
  command('mute');
  assert(audio.volume === 0.4 && dispatched.at(-1).volume === 0.4, 'Unmute lost volume');
  command('next');
  assert(dispatched.at(-1).direction === 1, 'Next missing');
  command('stop');
  assert(dispatched.at(-1).type === 'reset', 'Stop missing');
  const count = dispatched.length;
  listeners.get('tray-playback-command')({ operation: 'stop', request: 4, trackId: 'a' });
  assert(dispatched.length === count, 'Stale control affected current track');
  await act(async () => root.unmount());
  assert(listeners.size === 0, 'Tray command subscription leaked');
  const popupHost = document.createElement('div');
  document.body.append(popupHost);
  const popupRoot = createRoot(popupHost);
  const popupCommands = [];
  let popupListener;
  const popupState = {
    title: 'Una mattina',
    artist: 'Dalal',
    status: 'playing',
    volume: 0.4,
    request: 5,
    trackId: 'a',
    canPrevious: false,
    canNext: true,
    theme: 'basic'
  };
  window.trayApi = {
    getTrayPlayback: async () => popupState,
    on: (_event, handler) => {
      popupListener = handler;
      return () => {};
    },
    trayPlaybackCommand: (value) => popupCommands.push(value),
    trayPopupHover: () => {}
  };
  await act(async () => popupRoot.render(<TrayPopup />));
  const button = (label) => popupHost.querySelector(`button[aria-label="${label}"]`);
  assert(
    button('Previous track').disabled && !button('Pause').disabled,
    'Popup availability wrong'
  );
  await act(async () => button('Pause').click());
  assert(
    popupCommands.at(-1).operation === 'toggle-play' && popupCommands.at(-1).request === 5,
    'Popup transport command lost its session'
  );
  await act(async () => popupListener({ ...popupState, status: 'paused', volume: 0 }));
  assert(button('Play') && button('Unmute'), 'Popup did not follow current pause and mute state');
  await act(async () => button('Unmute').click());
  assert(popupCommands.at(-1).operation === 'mute', 'Popup unmute missing');
  const slider = popupHost.querySelector('input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      slider,
      '72'
    );
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert(
    popupCommands.at(-1).operation === 'volume' && popupCommands.at(-1).value === 0.72,
    'Popup slider not connected'
  );
  await act(async () => button('Stop').click());
  assert(popupCommands.at(-1).operation === 'stop', 'Popup Stop missing');
  await act(async () =>
    popupListener({
      ...popupState,
      status: 'idle',
      title: '',
      artist: '',
      canPrevious: false,
      canNext: false
    })
  );
  assert(
    button('Play').disabled &&
      button('Stop').disabled &&
      popupHost.textContent.includes('No current track'),
    'Empty popup controls remained active'
  );
  await act(async () => popupListener(popupState));
  const popupElement = popupHost.querySelector('.tray-popup');
  const readStyle = () => ({
    surface: window.getComputedStyle(popupElement).backgroundColor,
    play: window.getComputedStyle(button('Pause')).color
  });
  const darkStyle = readStyle();
  await act(async () => popupListener({ ...popupState, theme: 'theme-1' }));
  const lightStyle = readStyle();
  assert(
    darkStyle.surface !== lightStyle.surface && darkStyle.play !== lightStyle.play,
    'Popup did not use current light and dark theme colors'
  );
  await act(async () => popupListener(popupState));
  window.popupPreviewReady = true;
  return [
    'PASS tray metadata, stale commands, transport volume and subscription cleanup',
    'PASS actual popup controls, live light/dark theme colors, volume, session IDs and idle state'
  ];
})();
