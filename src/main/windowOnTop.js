import process from 'node:process';

export function applyWindowAlwaysOnTop(window, enabled, platform = process.platform) {
  // Electron's Windows "floating" level restacks behind the taskbar, even when
  // the taskbar itself is below ordinary apps. Avoid that restacking path.
  window.setAlwaysOnTop(
    enabled,
    enabled ? (platform === 'win32' ? 'pop-up-menu' : 'floating') : 'normal'
  );
  if (enabled && platform === 'win32' && window.isVisible() && !window.isMinimized()) {
    window.moveTop();
  }
}
