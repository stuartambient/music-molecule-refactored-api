import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWindowRenderer, rendererEntryUrl } from './rendererLocation.js';
import { registerWindowAccess } from './ipcAccess.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';
export function createEqualizerWindow({ getMainWindow, read, icon }) {
  let window,
    ready = false,
    disposed = false;
  const refreshPin = () => {
    const owner = getMainWindow();
    if (window && !window.isDestroyed() && owner && !owner.isDestroyed())
      applyWindowAlwaysOnTop(window, owner.isAlwaysOnTop());
  };
  const refresh = async () => {
    if (!ready || !window || window.isDestroyed()) return;
    const target = window;
    const state = await read();
    if (target === window && !target.isDestroyed())
      target.webContents.send('equalizer-state', state);
  };
  return {
    getWindow: () => window,
    hide() {
      if (window && !window.isDestroyed()) window.hide();
      return true;
    },
    async toggle() {
      if (window && !window.isDestroyed() && window.isVisible()) return this.hide();
      return this.open();
    },
    refresh,
    refreshPin,
    async open() {
      if (disposed) throw new Error('Music Molecule is closing.');
      if (window && !window.isDestroyed()) {
        if (ready) {
          window.show();
          window.focus();
          refreshPin();
          await refresh();
        }
        return true;
      }
      const owner = getMainWindow();
      const bounds = owner.getBounds(),
        area = screen.getDisplayMatching(bounds).workArea;
      const width = 480,
        height = 360;
      window = new BrowserWindow({
        width,
        height,
        minWidth: 460,
        minHeight: 360,
        x: Math.min(Math.max(area.x, bounds.x + bounds.width + 12), area.x + area.width - width),
        y: Math.min(Math.max(area.y, bounds.y), area.y + area.height - height),
        title: 'Music Molecule — Equalizer',
        icon,
        parent: owner,
        modal: false,
        show: false,
        backgroundColor: '#101214',
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(path.dirname(fileURLToPath(import.meta.url)), '../preload/index.js'),
          additionalArguments: ['--window-role=equalizer'],
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false
        }
      });
      const target = window;
      // The shared renderer title must not replace this window's native title.
      target.on('page-title-updated', (event) => event.preventDefault());
      registerWindowAccess(target, 'equalizer', rendererEntryUrl('index'));
      target.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      owner.on('always-on-top-changed', refreshPin);
      target.on('focus', refreshPin);
      target.on('close', (event) => {
        if (!disposed) {
          event.preventDefault();
          target.hide();
        }
      });
      target.on('closed', () => {
        owner.removeListener('always-on-top-changed', refreshPin);
        if (window === target) {
          window = null;
          ready = false;
        }
      });
      target.once('ready-to-show', () => {
        if (target.isDestroyed() || disposed) return;
        ready = true;
        target.show();
        refreshPin();
        void refresh().catch(() => {});
      });
      try {
        await loadWindowRenderer(target, 'index');
      } catch (error) {
        target.destroy();
        throw error;
      }
      return true;
    },
    close() {
      disposed = true;
      if (window && !window.isDestroyed()) window.destroy();
    }
  };
}
