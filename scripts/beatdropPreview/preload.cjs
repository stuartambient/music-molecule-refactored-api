const { contextBridge, ipcRenderer } = require('electron');
const copyFrames = process.argv.includes('--preview-copy-frames');
if (!copyFrames)
  ipcRenderer.on('preview-frame', (_event, frame) => {
    const pixels = frame.pixels;
    let buffer;
    if (pixels?.byteLength)
      buffer =
        pixels.byteOffset === 0 && pixels.byteLength === pixels.buffer.byteLength
          ? pixels.buffer
          : pixels.buffer.slice(pixels.byteOffset, pixels.byteOffset + pixels.byteLength);
    window.postMessage(
      {
        type: 'mm-preview-frame',
        frame: {
          epoch: frame.epoch,
          width: frame.width,
          height: frame.height,
          sourceFrame: frame.sourceFrame,
          error: frame.error,
          pixels: buffer
        }
      },
      '*',
      buffer ? [buffer] : []
    );
  });
contextBridge.exposeInMainWorld('preview', {
  frameTransport: copyFrames ? 'copy' : 'transfer',
  onPresetCatalog: (callback) =>
    ipcRenderer.on('preview-preset-catalog', (_event, value) => callback(value)),
  onPresets: (callback) => ipcRenderer.on('preview-presets', (_event, value) => callback(value)),
  onPresetError: (callback) =>
    ipcRenderer.on('preview-preset-error', (_event, value) => callback(value)),
  selectPreset: (id) => ipcRenderer.send('preview-select-preset', id),
  presetSettings: (value) =>
    ipcRenderer.send('preview-preset-settings', {
      auto: !!value.auto,
      seconds: Number(value.seconds)
    }),
  framePacing: process.argv.includes('--preview-immediate-draw') ? 'immediate' : 'display',
  onSong: (callback) => ipcRenderer.on('preview-song', (_event, value) => callback(value)),
  onFrame: (callback) => ipcRenderer.on('preview-frame', (_event, value) => callback(value)),
  ready: () => ipcRenderer.send('preview-ready'),
  painted: (stats) =>
    ipcRenderer.send('preview-painted', {
      epoch: stats?.epoch,
      drawMs: Number.isFinite(stats?.drawMs) ? stats.drawMs : 0,
      count: stats?.count === 2 ? 2 : 1
    }),
  fullscreen: (mode) => ipcRenderer.send('preview-fullscreen', mode === 'exit' ? 'exit' : 'toggle'),
  onReset: (callback) => ipcRenderer.on('preview-reset', callback),
  restart: () => ipcRenderer.send('preview-restart'),
  next: () => ipcRenderer.send('preview-next'),
  close: () => ipcRenderer.send('preview-close')
});
