import { mainWindowAlwaysOnTopEnabled } from '../shared/displayPreferences.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';

const modes = {
  default: { size: [800, 600], resizable: true },
  'player-library': { size: [660, 500], resizable: true },
  player: { size: [300, 500], resizable: false },
  mini: { size: [290, 350], resizable: false },
  'mini-equalizer': { size: [290, 550], resizable: false },
  'mini-expanded-equalizer': { size: [290, 820], resizable: false },
  'mini-expanded': { size: [290, 620], resizable: false }
};

export function createWindowPresentation(getWindow, getPreferences = () => ({})) {
  let mode;
  let artwork;
  let currentWindow;
  function activeWindow() {
    const window = getWindow();
    if (window !== currentWindow) {
      currentWindow = window;
      mode = undefined;
      artwork = null;
    }
    return window;
  }

  function applyAlwaysOnTop(window) {
    applyWindowAlwaysOnTop(window, mainWindowAlwaysOnTopEnabled(getPreferences()));
  }

  function configure(window, next) {
    const config = modes[next];
    if (window.isMaximized()) window.unmaximize();
    window.setResizable(true);
    window.setMinimumSize(...config.size);
    window.setSize(...config.size, false);
    window.setMaximizable(config.resizable);
    window.setResizable(config.resizable);
    applyAlwaysOnTop(window);
  }

  return {
    refreshAlwaysOnTop() {
      const window = activeWindow();
      if (window && !window.isDestroyed()) applyAlwaysOnTop(window);
    },
    setMode(next) {
      const window = activeWindow();
      if (!modes[next] || mode === next || !window || window.isDestroyed()) return;
      mode = next;
      if (!artwork) configure(window, next);
    },
    setArtwork(enabled) {
      const window = activeWindow();
      if (!window || window.isDestroyed()) return false;
      if (enabled) {
        if (artwork) return true;
        artwork = {
          mode,
          bounds: window.getNormalBounds(),
          maximized: window.isMaximized(),
          minimum: window.getMinimumSize(),
          resizable: window.isResizable(),
          maximizable: window.isMaximizable()
        };
        window.setResizable(true);
        window.setMaximizable(true);
        applyAlwaysOnTop(window);
        window.setMinimumSize(480, 360);
        window.maximize();
        return true;
      }
      if (!artwork) return false;
      const previous = artwork;
      artwork = null;
      if (previous.mode !== mode) configure(window, mode);
      else {
        window.setMinimumSize(...previous.minimum);
        if (previous.maximized) window.maximize();
        else {
          window.unmaximize();
          window.setBounds(previous.bounds, false);
        }
        window.setMaximizable(previous.maximizable);
        window.setResizable(previous.resizable);
        applyAlwaysOnTop(window);
      }
      return false;
    }
  };
}
