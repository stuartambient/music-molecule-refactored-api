// Butterchurn expects 1024 unsigned samples at 44.1 kHz. Resample the most
// recent real analyser samples, including when playback is running at 96/192 kHz.
export function visualizerWaveform(samples, sampleRate) {
  const waveform = new Uint8Array(1024);
  waveform.fill(128);
  const step = sampleRate / 44100;
  const start = samples.length - 1 - 1023 * step;
  if (!Number.isFinite(step) || step <= 0 || start < 0) return waveform;
  for (let index = 0; index < 1024; index++) {
    const offset = start + index * step;
    const lower = Math.floor(offset);
    const fraction = offset - lower;
    const value =
      samples[lower] * (1 - fraction) + samples[Math.min(lower + 1, samples.length - 1)] * fraction;
    waveform[index] = Math.max(0, Math.min(255, Math.round(128 + value * 127)));
  }
  return waveform;
}

export function analyserWindowSize(sampleRate) {
  return Math.min(
    32768,
    Math.max(2048, 2 ** Math.ceil(Math.log2((1024 * sampleRate) / 44100 + 2)))
  );
}
