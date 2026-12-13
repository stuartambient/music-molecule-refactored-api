import { BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerWindowAccess, rendererEntryUrl } from './ipcAccess.js';
import { loadWindowRenderer } from './rendererLocation.js';
import { MpvPcmAnalysis } from './mpvPcmAnalysis.js';
import presentationTools from '../shared/visualizerPresentation.cjs';

export function createVisualizerWindow({ getMainWindow, service, icon, preloadPath }) {
  let window,
    loading,
    wasVisible = false,
    style = 'milkdrop';
  let savedPresentation,
    paintResolve,
    disposed = false;
  let frame = {
    title: '',
    artist: '',
    playing: false,
    source: 'builtin',
    level: 0,
    peak: 0,
    available: true
  };
  let mpvLevel = { level: 0, peak: 0, available: false };
  const active = () =>
    !!window && !window.isDestroyed() && window.isVisible() && !window.isMinimized();
  function nativeFrame() {
    if (frame.source !== 'mpv' || !service.session || !service.state) return frame;
    const state = service.state;
    const track =
      service.entries.get(service.currentId)?.track ||
      service.session.queue?.find((track) => track.track_id === state.trackId);
    if (!track) return frame;
    if (frame.trackId === state.trackId)
      return {
        ...frame,
        playing: !state.paused && !state.ended && !state.error && !service.halted
      };
    return {
      ...frame,
      title: String(track.title || track.audiotrack?.split(/[\\/]/).pop() || ''),
      artist: String(track.performers || ''),
      playing: !state.paused && !state.ended && !state.error && !service.halted
    };
  }
  const snapshot = () => ({
    ...nativeFrame(),
    ...(frame.source === 'mpv' ? mpvLevel : {}),
    ...(!nativeFrame().playing ? { level: 0, peak: 0, waveform: undefined } : {})
  });
  const publish = () => {
    if (active()) window.webContents.send('visualizer-state', snapshot());
  };
  const pcm = new MpvPcmAnalysis({
    executable: service.client.executable,
    getPlayback: () => {
      if (!service.session || service.halted || !service.state) return null;
      const state = service.state;
      const track =
        service.entries.get(service.currentId)?.track ||
        service.session.queue?.find((track) => track.track_id === state.trackId);
      if (!track || !Number.isFinite(state.position)) return null;
      return {
        key: state.entryKey || service.session.sessionId + ':' + state.trackId,
        file: track.audiotrack,
        position: state.position,
        paused: state.paused,
        seeking: state.seeking,
        ready: state.ready && !service.loading,
        ended: state.ended
      };
    },
    onFrame: (levels) => {
      if (!active() || style !== 'milkdrop' || frame.source !== 'mpv') return;
      mpvLevel = levels;
      publish();
    }
  });
  function visibility() {
    const visible = active();
    const main = getMainWindow();
    if (wasVisible !== visible && main && !main.isDestroyed())
      main.webContents.send('visualizer-visibility', visible);
    wasVisible = visible;
    pcm.setEnabled(visible && frame.source === 'mpv' && style === 'milkdrop');
  }
  let nativeEntry;
  const nativeChanged = () => {
    if (nativeEntry !== service.state?.entryKey) {
      nativeEntry = service.state?.entryKey;
      mpvLevel = { level: 0, peak: 0, available: false };
    }
    publish();
  };
  service.on('state', nativeChanged);
  return {
    async open(presentation) {
      if (disposed) throw new Error('Music Molecule is closing.');
      if (window && !window.isDestroyed()) {
        await loading;
        if (window.isMinimized()) window.restore();
        window.show();
        window.focus();
        return;
      }
      const initial = presentationTools.normalize(presentation) || savedPresentation;
      window = new BrowserWindow({
        width: 960,
        height: 640,
        ...initial?.bounds,
        minWidth: 480,
        minHeight: 360,
        show: false,
        title: 'Music Molecule — Visualizer',
        backgroundColor: '#070d18',
        icon,
        autoHideMenuBar: true,
        webPreferences: {
          preload:
            preloadPath ||
            path.join(path.dirname(fileURLToPath(import.meta.url)), '../preload/visualizer.js'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false
        }
      });
      const opened = window;
      const painted = new Promise((resolve) => {
        paintResolve = resolve;
      });
      window.on('close', () => {
        savedPresentation = presentationTools.read(opened) || savedPresentation;
      });
      registerWindowAccess(window, 'visualizer', rendererEntryUrl('visualizer'));
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      for (const event of ['show', 'hide', 'minimize', 'restore']) window.on(event, visibility);
      window.on('closed', () => {
        paintResolve?.(false);
        paintResolve = undefined;
        window = null;
        loading = null;
        mpvLevel = { level: 0, peak: 0, available: false };
        style = 'milkdrop';
        visibility();
      });
      try {
        loading = loadWindowRenderer(window, 'visualizer');
        await loading;
        if (!window || window.isDestroyed()) return;
        presentationTools.apply(window, initial);
        window.show();
        publish();
        let timer;
        const ready = await Promise.race([
          painted,
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(false), 10000);
          })
        ]);
        clearTimeout(timer);
        if (!ready && !disposed && window && !window.isDestroyed())
          throw new Error('Butterchurn did not finish opening.');
      } catch (error) {
        window?.destroy();
        throw error;
      }
    },
    isOpen() {
      return !!window && !window.isDestroyed();
    },
    presentation() {
      return presentationTools.read(window) || savedPresentation;
    },
    async capture() {
      const value = await presentationTools.capture(window);
      return { ...value, presentation: value.presentation || savedPresentation };
    },
    rendered(sender) {
      if (window && !window.isDestroyed() && window.webContents === sender) {
        paintResolve?.(true);
        paintResolve = undefined;
      }
    },
    async stop() {
      savedPresentation = presentationTools.read(window) || savedPresentation;
      window?.destroy();
      await pcm.close();
    },
    update(value) {
      frame = value;
      if (frame.source !== 'mpv' || !frame.playing)
        mpvLevel = { level: 0, peak: 0, available: true };
      visibility();
      publish();
    },
    snapshot,
    setStyle(value) {
      if (style === value) return;
      style = value;
      mpvLevel = { level: 0, peak: 0, available: false, analysisPending: value === 'milkdrop' };
      visibility();
      publish();
    },
    action(operation) {
      if (!window || window.isDestroyed()) return;
      if (operation === 'fullscreen') presentationTools.fullscreen(window, !window.isFullScreen());
      if (operation === 'exit-fullscreen') presentationTools.fullscreen(window, false);
      if (operation === 'close') window.close();
    },
    close() {
      disposed = true;
      service.off('state', nativeChanged);
      window?.destroy();
      return pcm.close();
    }
  };
}
