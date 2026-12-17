import butterchurnModule from 'butterchurn';
import { milkdropPresets, initialMilkdropPresetName } from './milkdropPresets.mjs';
const butterchurn = butterchurnModule.default || butterchurnModule;
export const milkdropPresetNames = milkdropPresets.map((preset) => preset.name);

export function createMilkdrop(canvas, onUnavailable, onPreset, savedPresetName) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: false
  });
  if (!gl) throw new Error('WebGL 2 is unavailable.');
  let visualizer,
    disposed = false,
    width = 0,
    height = 0,
    current = -1,
    drawn = false,
    age = 0;
  const samples = new Uint8Array(1024);
  samples.fill(128);
  const audioLevels = { timeByteArray: samples, timeByteArrayL: samples, timeByteArrayR: samples };
  const lost = (event) => {
    event.preventDefault();
    if (!disposed) onUnavailable();
  };
  canvas.addEventListener('webglcontextlost', lost);
  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener('webglcontextlost', lost);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    visualizer = null;
  }
  try {
    // Raw audio snapshots are supplied explicitly. No AudioContext, microphone,
    // audio output or second file decoder is created in this window.
    visualizer = butterchurn.createVisualizer(null, canvas, {
      width: 960,
      height: 640,
      pixelRatio: 1,
      textureRatio: 1,
      meshWidth: 32,
      meshHeight: 24
    });
  } catch (error) {
    dispose();
    throw error;
  }
  function preset(index, blend = 3) {
    if (disposed) return;
    const next =
      ((index % milkdropPresets.length) + milkdropPresets.length) % milkdropPresets.length;
    visualizer.loadPreset(milkdropPresets[next].create(), current < 0 ? 0 : blend);
    current = next;
    age = 0;
    drawn = false;
    onPreset?.(next);
  }
  try {
    preset(
      Math.max(
        0,
        milkdropPresets.findIndex(
          (item) =>
            item.name ===
            (milkdropPresetNames.includes(savedPresetName)
              ? savedPresetName
              : initialMilkdropPresetName)
        )
      ),
      0
    );
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    preset,
    resize(nextWidth, nextHeight, ratio) {
      const scale = Math.min(ratio, 1);
      const w = Math.max(1, Math.round(nextWidth * scale)),
        h = Math.max(1, Math.round(nextHeight * scale));
      if (disposed || (width === w && height === h)) return;
      width = w;
      height = h;
      canvas.width = w;
      canvas.height = h;
      visualizer.setRendererSize(w, h);
      drawn = false;
    },
    render(frame, intensity, dt, autoPresets) {
      if (disposed) return false;
      if (!frame.playing && drawn) return false;
      if (frame.playing && (!frame.available || !Array.isArray(frame.waveform))) {
        if (drawn) return false;
        // Show one static starting image while real audio analysis is being prepared.
        samples.fill(128);
        visualizer.render({ audioLevels, elapsedTime: 0 });
        drawn = true;
        return true;
      }
      if (frame.playing) {
        for (let i = 0; i < 1024; i++)
          samples[i] = Math.max(
            0,
            Math.min(255, Math.round(128 + (frame.waveform[i] - 128) * intensity))
          );
      } else samples.fill(128);
      if (frame.playing && autoPresets) age += dt;
      else if (!autoPresets) age = 0;
      if (autoPresets && age >= 45) preset(current + 1);
      visualizer.render({ audioLevels, elapsedTime: dt });
      drawn = true;
      return true;
    },
    dispose
  };
}
