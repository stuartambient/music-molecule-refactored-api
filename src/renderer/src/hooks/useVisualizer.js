import { useEffect, useRef } from 'react';
import { analyserWindowSize, visualizerWaveform } from '../utility/visualizerWaveform';

// Capture the existing built-in output; never open a microphone or a second file.
export default function useVisualizer(state) {
  const refresh = useRef(null);
  const current = useRef(state);
  current.current = state;
  useEffect(() => {
    if (!window.ipcApi?.on || !window.ipcApi.visualizerFrame) return;
    let timer,
      context,
      stream,
      node,
      analyser,
      samples,
      tappedGain,
      active = false,
      captureKey = null;
    const release = () => {
      clearTimeout(timer);
      if (tappedGain && analyser) {
        try {
          tappedGain.disconnect(analyser);
        } catch {
          /* Transport already disposed. */
        }
      }
      node?.disconnect();
      stream?.getTracks().forEach((track) => track.stop());
      if (context) void context.close().catch(() => {});
      context = stream = node = analyser = tappedGain = samples = null;
      captureKey = null;
    };
    const sample = () => {
      if (!active) return;
      clearTimeout(timer);
      const state = current.current;
      const audio = state.audioRef?.current;
      const transport = audio?.transport;
      const playing = !!state.playbackTrack && !state.pause && !audio?.paused && !audio?.ended;
      const source = state.playbackBackend === 'mpv' ? 'mpv' : 'builtin';
      let waveform;
      let level = 0,
        peak = 0,
        available = source === 'mpv' || !playing;
      if (source === 'builtin' && playing) {
        try {
          const key = `${state.playbackRequest}:${transport?.kind || 'native'}`;
          if (captureKey !== key) release();
          captureKey = key;
          if (!analyser && transport?.kind === 'gapless') {
            analyser = transport.context.createAnalyser();
            analyser.fftSize = analyserWindowSize(transport.context.sampleRate);
            tappedGain = transport.gain;
            tappedGain.connect(analyser);
            samples = new Float32Array(analyser.fftSize);
          } else if (!analyser && transport === audio.nativeAudio && transport.readyState >= 2) {
            stream = transport.captureStream();
            if (!stream.getAudioTracks().length) {
              stream.getTracks().forEach((track) => track.stop());
              stream = null;
            } else {
              context = new AudioContext();
              node = context.createMediaStreamSource(stream);
              analyser = context.createAnalyser();
              analyser.fftSize = analyserWindowSize(context.sampleRate);
              node.connect(analyser);
              samples = new Float32Array(analyser.fftSize);
              void context.resume().catch(() => {});
            }
          }
          if (analyser) {
            analyser.getFloatTimeDomainData(samples);
            let squares = 0;
            for (const value of samples.subarray(Math.max(0, samples.length - 1024))) {
              squares += value * value;
              peak = Math.max(peak, Math.abs(value));
            }
            level = Math.sqrt(squares / Math.min(1024, samples.length));
            waveform = Array.from(visualizerWaveform(samples, analyser.context.sampleRate));
            available = true;
          }
        } catch {
          release();
          available = false;
        }
      } else if (analyser) release();
      window.ipcApi.visualizerFrame({
        trackId: String(state.playbackTrack?.track_id || ''),
        title: String(state.playbackTrack?.title || state.title || ''),
        artist: String(state.playbackTrack?.performers || state.artist || ''),
        playing,
        source,
        level: Math.min(1, level),
        peak: Math.min(1, peak),
        available,
        ...(waveform ? { waveform } : {})
      });
      timer = setTimeout(sample, 100);
    };
    refresh.current = sample;
    const off = window.ipcApi.on('visualizer-visibility', (visible) => {
      if (active === visible) return;
      active = visible;
      if (active) sample();
      else release();
    });
    return () => {
      active = false;
      refresh.current = null;
      off();
      release();
    };
  }, []);
  // Track text and transport changes must not wait for a background sampling timer.
  useEffect(() => {
    refresh.current?.();
  }, [
    state.playbackTrack,
    state.playbackRequest,
    state.title,
    state.artist,
    state.pause,
    state.playbackBackend
  ]);
}
