// Native file dialogs must not sit underneath the app's independent topmost windows.
export function createFileDialogs({ dialog, getWindows, restoreAlwaysOnTop }) {
  let active = 0;
  const watched = new Map();
  function lower(window) {
    if (!window || window.isDestroyed()) return;
    if (!watched.has(window)) {
      const guard = () => {
        if (active && !window.isDestroyed() && window.isAlwaysOnTop())
          window.setAlwaysOnTop(false, 'normal');
      };
      watched.set(window, guard);
      window.on('always-on-top-changed', guard);
    }
    if (window.isAlwaysOnTop()) window.setAlwaysOnTop(false, 'normal');
  }
  async function show(method, owner, options) {
    if (!owner || owner.isDestroyed()) throw new Error('The requesting window has closed.');
    active++;
    try {
      for (const window of new Set([...getWindows(), owner])) lower(window);
      if (owner.isMinimized()) owner.restore();
      if (!owner.isVisible()) owner.show();
      owner.moveTop();
      owner.focus();
      return await dialog[method](owner, options);
    } finally {
      active--;
      if (!active) {
        for (const [window, guard] of watched)
          window.removeListener('always-on-top-changed', guard);
        watched.clear();
        // Re-read current preferences, including changes made while a dialog was open.
        restoreAlwaysOnTop();
        if (!owner.isDestroyed() && owner.isVisible() && !owner.isMinimized()) {
          owner.moveTop();
          owner.focus();
        }
      }
    }
  }
  return {
    showOpenDialog: (owner, options) => show('showOpenDialog', owner, options),
    showSaveDialog: (owner, options) => show('showSaveDialog', owner, options)
  };
}
