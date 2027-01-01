import { BrowserWindow } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadWindowRenderer, rendererEntryUrl } from './rendererLocation.js';
import { registerWindowAccess } from './ipcAccess.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';

// A fixed companion to the regular player. It never changes the owner's bounds.
export function createAttachedEqualizerWindow({
  getMainWindow,
  read,
  icon,
  getAlwaysOnTop,
  onHide = () => {}
}) {
  let window,
    owner,
    ready = false,
    wanted = false,
    disposed = false;
  let anchor = { left: 0, top: 428, width: 300 };
  let removeOwnerListeners = () => {};
  const live = () => window && !window.isDestroyed();
  let pinning = false;
  const refreshPin = (_event, changed) => {
    if (pinning || !live() || !owner || owner.isDestroyed()) return;
    // Windows can temporarily report the owner's flag differently while restacking owned windows.
    const enabled = getAlwaysOnTop
      ? getAlwaysOnTop()
      : typeof changed === 'boolean'
        ? changed
        : owner.isAlwaysOnTop();
    if (window.isAlwaysOnTop() === enabled) return;
    pinning = true;
    try {
      applyWindowAlwaysOnTop(window, enabled);
    } finally {
      pinning = false;
    }
  };
  const follow = () => {
    if (!live() || !owner || owner.isDestroyed()) return;
    const bounds = owner.getContentBounds();
    const zoom = owner.webContents.getZoomFactor();
    const next = {
      x: Math.round(bounds.x + anchor.left * zoom),
      y: Math.round(bounds.y + anchor.top * zoom),
      width: Math.round(anchor.width * zoom),
      height: Math.round(200 * zoom)
    };
    if (window.webContents.getZoomFactor() !== zoom) window.webContents.setZoomFactor(zoom);
    const previous = window.getBounds();
    if (Object.keys(next).some((key) => next[key] !== previous[key])) window.setBounds(next, false);
  };
  const sync = () => {
    if (!live()) return;
    if (
      ready &&
      wanted &&
      owner &&
      !owner.isDestroyed() &&
      owner.isVisible() &&
      !owner.isMinimized()
    ) {
      follow();
      if (!window.isVisible()) window.showInactive();
      refreshPin();
    } else window.hide();
  };
  const hide = (notify = false) => {
    wanted = false;
    if (live()) window.hide();
    if (notify) onHide();
    return true;
  };
  const refresh = async () => {
    if (!live() || !ready) return;
    const target = window;
    const state = await read();
    if (window === target && !target.isDestroyed())
      target.webContents.send('equalizer-state', state);
  };
  const ensureWindow = async () => {
    if (live()) return;
    owner = getMainWindow();
    if (!owner || owner.isDestroyed()) throw new Error('The player window is not available.');
    window = new BrowserWindow({
      width: 300,
      height: 200,
      frame: false,
      transparent: false,
      resizable: false,
      movable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      parent: owner,
      modal: false,
      show: false,
      icon,
      title: 'Music Molecule — Equalizer',
      backgroundColor: '#101214',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(path.dirname(fileURLToPath(import.meta.url)), '../preload/index.js'),
        additionalArguments: ['--window-role=equalizer', '--equalizer-attached'],
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    const target = window;
    target.on('page-title-updated', (event) => event.preventDefault());
    registerWindowAccess(target, 'equalizer', rendererEntryUrl('index'));
    target.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    const events = [
      'move',
      'resize',
      'show',
      'hide',
      'minimize',
      'restore',
      'maximize',
      'unmaximize'
    ];
    for (const event of events) owner.on(event, sync);
    owner.on('always-on-top-changed', refreshPin);
    const currentOwner = owner;
    removeOwnerListeners = () => {
      for (const event of events) currentOwner.removeListener(event, sync);
      currentOwner.removeListener('always-on-top-changed', refreshPin);
    };
    target.on('focus', refreshPin);
    target.on('move', follow);
    target.on('close', (event) => {
      if (!disposed) {
        event.preventDefault();
        hide(true);
      }
    });
    target.on('closed', () => {
      removeOwnerListeners();
      if (window === target) {
        window = null;
        ready = false;
      }
    });
    target.once('ready-to-show', () => {
      if (target.isDestroyed() || disposed) return;
      ready = true;
      sync();
      void refresh().catch(() => {});
    });
    try {
      await loadWindowRenderer(target, 'index');
      // Owned, initially hidden windows can finish loading before a paint is scheduled.
      if (!target.isDestroyed() && !disposed) {
        ready = true;
        sync();
        void refresh().catch(() => {});
      }
    } catch (error) {
      if (!target.isDestroyed()) target.destroy();
      throw error;
    }
  };
  return {
    getWindow: () => window,
    refresh,
    refreshPin,
    hide,
    async set(value) {
      if (disposed) throw new Error('Music Molecule is closing.');
      anchor = { left: value.left, top: value.top, width: value.width };
      wanted = value.visible;
      if (!wanted) return hide();
      await ensureWindow();
      sync();
      return true;
    },
    close() {
      disposed = true;
      wanted = false;
      removeOwnerListeners();
      if (live()) window.destroy();
    }
  };
}
