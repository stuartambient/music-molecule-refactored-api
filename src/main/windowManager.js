import { BrowserWindow, screen } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { childWindowBounds } from './childWindowBounds.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';
import { guardedIpc, registerWindowAccess, rendererEntryUrl } from './ipcAccess.js';
import { loadWindowRenderer } from './rendererLocation.js';

const preloadDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '../preload');

// The application supplies live accessors; this module never imports startup code.
export function createWindowManager({ getMainWindow, getThemePreferences, confirmClose }) {
  const windows = new Map();

  function childAlwaysOnTop() {
    const mainWindow = getMainWindow();
    return !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isAlwaysOnTop();
  }

  function applyAlwaysOnTop(window) {
    const enabled = childAlwaysOnTop();
    applyWindowAlwaysOnTop(window, enabled);
  }

  function refreshChildAlwaysOnTop() {
    for (const entry of windows.values()) {
      if (!entry.closing && !entry.window.isDestroyed()) applyAlwaysOnTop(entry.window);
    }
  }

  function deliverPendingData(entry) {
    if (
      !entry.readyToShow ||
      !entry.rendererReady ||
      !entry.pending ||
      entry.closing ||
      entry.window.isDestroyed()
    )
      return;
    entry.window.webContents.send('send-to-child', entry.data);
    entry.pending = false;
  }

  // A ready message releases data only for the top-level renderer that sent it.
  guardedIpc.on('child-ready', (event) => {
    const entry = [...windows.values()].find(({ window }) => window.webContents === event.sender);
    if (
      !entry ||
      entry.window.isDestroyed() ||
      entry.closing ||
      event.senderFrame !== entry.window.webContents.mainFrame
    )
      return;
    entry.rendererReady = true;
    deliverPendingData(entry);
  });

  function sendToChild(name, data) {
    const entry = windows.get(name);
    if (!entry || entry.closing || entry.window.isDestroyed()) return false;
    entry.data = data;
    entry.hasData = true;
    entry.pending = true;
    deliverPendingData(entry);
    return true;
  }

  function createOrUpdateChildWindow(name, type, config, data, opener) {
    const existing = windows.get(name);
    if (existing?.closing && !existing.window.isDestroyed()) {
      return new Promise((resolve) => existing.window.once('closed', resolve)).then(() =>
        createOrUpdateChildWindow(name, type, config, data, opener)
      );
    }
    if (existing && !existing.window.isDestroyed()) {
      if (data !== undefined) sendToChild(name, data);
      if (existing.readyToShow) {
        if (existing.window.isMinimized()) existing.window.restore();
        existing.window.show();
        applyAlwaysOnTop(existing.window);
        existing.window.focus();
      }
      return;
    }

    const parent = getWindow(config.parent) || null;
    const origin = parent || opener || getMainWindow();
    const bounds =
      origin && !origin.isDestroyed()
        ? childWindowBounds(
            origin.getBounds(),
            config,
            screen.getDisplayMatching(origin.getBounds()).workArea,
            [origin, ...getWindowNames().map(getWindow)].map((window) => window.getBounds())
          )
        : { width: config.width, height: config.height };

    if (!['metadataEditing', 'coverSearchAlt'].includes(config.preload))
      throw new Error('Unknown child preload.');
    const { theme, mainTheme, editorTheme } = getThemePreferences();
    const role = config.role || (config.preload === 'metadataEditing' ? 'editor' : 'cover');
    const window = new BrowserWindow({
      ...bounds,
      show: config.show,
      parent,
      modal: !!config.parent,
      alwaysOnTop: childAlwaysOnTop(),
      resizable: config.resizable,
      webPreferences: {
        preload: path.join(preloadDirectory, `${config.preload}.js`),
        additionalArguments: [
          `--theme=${theme}`,
          `--mainTheme=${mainTheme}`,
          `--editorTheme=${editorTheme}`,
          `--window-role=${role}`,
          `--editor-layout=${config.layout || 'grid'}`
        ],
        sandbox: true,
        webSecurity: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    });
    registerWindowAccess(window, role, rendererEntryUrl(config.preload));
    const entry = {
      preload: config.preload,
      window,
      readyToShow: false,
      rendererReady: false,
      closing: false,
      data,
      hasData: data !== undefined,
      pending: data !== undefined
    };
    windows.set(name, entry);
    window.removeMenu();
    if (config.layout === 'track-card')
      window.webContents.on('will-prevent-unload', (event) => {
        if (confirmClose?.(window)) event.preventDefault();
        else entry.closing = false;
      });
    if (config.preload === 'coverSearchAlt') {
      window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      window.webContents.on('will-navigate', (event) => event.preventDefault());
    }

    window.webContents.on('did-start-navigation', (event) => {
      if (!event.isMainFrame || event.isSameDocument) return;
      entry.rendererReady = false;
      entry.pending = entry.hasData;
    });
    window.once('ready-to-show', () => {
      if (entry.closing || window.isDestroyed()) return;
      entry.readyToShow = true;
      deliverPendingData(entry);
      window.show();
      applyAlwaysOnTop(window);
      window.focus();
    });
    window.on('close', () => {
      entry.closing = true;
    });
    window.on('closed', () => {
      if (windows.get(name) !== entry) return;
      windows.delete(name);
      const mainWindow = getMainWindow();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('window-closed', name);
      }
    });

    const loading = loadWindowRenderer(window, config.preload);
    loading.catch((error) => console.error('Child window failed to load:', name, error.message));
  }

  function getWindow(name) {
    const entry = windows.get(name);
    return entry && !entry.closing && !entry.window.isDestroyed() ? entry.window : undefined;
  }

  function getWindowNames() {
    return [...windows.keys()].filter((name) => getWindow(name));
  }

  function broadcastThemePreferences(preferences) {
    for (const entry of windows.values()) {
      if (entry.preload === 'metadataEditing' && !entry.closing && !entry.window.isDestroyed()) {
        entry.window.webContents.send('theme-preferences-updated', preferences);
      }
    }
  }

  return {
    createOrUpdateChildWindow,
    sendToChild,
    getWindowNames,
    getWindow,
    broadcastThemePreferences,
    refreshChildAlwaysOnTop
  };
}
