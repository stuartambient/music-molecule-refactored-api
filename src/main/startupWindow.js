import { BrowserWindow } from 'electron';
import { loadWindowRenderer } from './rendererLocation.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';

export async function createStartupWindow({ alwaysOnTop = false } = {}) {
  const window = new BrowserWindow({
    width: 400,
    height: 260,
    frame: false,
    show: false,
    alwaysOnTop,
    resizable: false,
    minimizable: false,
    maximizable: false,
    backgroundColor: '#142530',
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  const painted = new Promise((resolve, reject) => {
    window.once('ready-to-show', resolve);
    window.once('closed', () => {
      const error = new Error('Startup was cancelled.');
      error.name = 'StartupCancelled';
      reject(error);
    });
  });
  try {
    const loading = loadWindowRenderer(window, 'splash');
    await Promise.all([painted, loading]);
    window.show();
    applyWindowAlwaysOnTop(window, alwaysOnTop);
    // Give the renderer a visible frame before synchronous database checks begin.
    await window.webContents.executeJavaScript(
      'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))'
    );
    return window;
  } catch (error) {
    if (window.isDestroyed()) error.name = 'StartupCancelled';
    else window.destroy();
    throw error;
  }
}
