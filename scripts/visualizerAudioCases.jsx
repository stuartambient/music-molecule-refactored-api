/* global window, document, Audio, AudioContext, EventTarget */
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import useVisualizer from '../src/renderer/src/hooks/useVisualizer';
import { PlaybackAudio } from '../src/renderer/src/utility/playbackAudio';
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
const frames = [];
let visibility, setState;
window.ipcApi = {
  on: (_channel, callback) => {
    visibility = callback;
    return () => {
      visibility = null;
    };
  },
  visualizerFrame: (frame) => frames.push(frame)
};
const audio = new PlaybackAudio(new Audio());
let state = {
  audioRef: { current: audio },
  playbackRequest: 1,
  playbackTrack: { title: 'Generated tone' },
  title: 'Generated tone',
  artist: 'Test',
  playbackBackend: 'builtin',
  pause: false
};
export function Harness() {
  const [value, set] = useState(state);
  setState = set;
  useVisualizer(value);
  return null;
}
const root = createRoot(document.getElementById('root'));
root.render(<Harness />);
window.visualizerTests = (async () => {
  await wait(80);
  audio.nativeAudio.src = window.visualizerTone;
  await audio.play();
  visibility(true);
  await wait(600);
  assert(
    frames.some((frame) => frame.available && frame.level > 0.1 && frame.peak > 0.2),
    'Built-in capture did not measure the actual tone'
  );
  assert(
    frames.some(
      (frame) =>
        frame.waveform?.length === 1024 &&
        frame.waveform.some((value) => Math.abs(value - 128) > 20)
    ),
    'Built-in playback has no actual waveform snapshot'
  );
  // Simulate a background-throttled sampling timer. React metadata updates must
  // still publish immediately, including clearing the previous artist.
  const nativeTimeout = window.setTimeout;
  window.setTimeout = (callback, delay, ...args) =>
    nativeTimeout(callback, callback.name === 'sample' ? 60000 : delay, ...args);
  await wait(150);
  state = {
    ...state,
    playbackRequest: 2,
    playbackTrack: { track_id: 'second', title: 'Next track', performers: 'Next artist' },
    title: 'Next track',
    artist: 'Next artist'
  };
  setState(state);
  await wait(40);
  assert(
    frames.at(-1).title === 'Next track' && frames.at(-1).artist === 'Next artist',
    'Metadata waited for the throttled sample timer'
  );
  window.setTimeout = nativeTimeout;
  const time = audio.currentTime;
  visibility(false);
  const count = frames.length;
  await wait(220);
  assert(
    frames.length === count && !audio.paused && audio.currentTime > time,
    'Closing visualizer interrupted built-in playback or kept sampling'
  );
  visibility(true);
  await wait(400);
  assert(frames.at(-1).level > 0.1, 'Built-in capture could not resume');
  audio.pause();
  state = { ...state, pause: true };
  setState(state);
  await wait(180);
  assert(
    frames.at(-1).level === 0 && !frames.at(-1).playing,
    'Paused output retained visual energy'
  );
  assert(!frames.at(-1).waveform, 'Paused playback retained an old waveform');
  visibility(false);
  const context = new AudioContext();
  const gain = context.createGain();
  gain.gain.value = 0.4;
  gain.connect(context.destination);
  const oscillator = context.createOscillator();
  oscillator.connect(gain);
  oscillator.start();
  await context.resume();
  const transport = new EventTarget();
  Object.assign(transport, {
    kind: 'gapless',
    context,
    gain,
    paused: false,
    ended: false,
    volume: 1,
    pause() {
      this.paused = true;
    }
  });
  audio.useTransport(transport);
  state = { ...state, pause: false, playbackRequest: 2 };
  setState(state);
  await wait(80);
  visibility(true);
  await wait(400);
  assert(frames.at(-1).level > 0.1, 'Buffered gapless output was not analyzed');
  assert(frames.at(-1).waveform?.length === 1024, 'Buffered gapless output has no waveform');
  visibility(false);
  assert(
    context.state === 'running' && !transport.paused,
    'Closing visualizer stopped the gapless context'
  );
  root.unmount();
  oscillator.stop();
  gain.disconnect();
  await context.close();
  audio.nativeAudio.pause();
  audio.nativeAudio.removeAttribute('src');
  audio.nativeAudio.load();
  assert(visibility === null, 'Visualizer event listener leaked');
  return [
    'PASS built-in and buffered gapless audio produce real nonzero levels',
    'PASS closing, reopening and pausing the visualizer preserve playback and release analysis'
  ];
})();
