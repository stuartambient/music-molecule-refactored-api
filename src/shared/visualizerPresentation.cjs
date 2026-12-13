const beforeFullscreen = new WeakMap();
function rectangle(value, minimumWidth = 1, minimumHeight = 1) {
  if (!value || !['x', 'y', 'width', 'height'].every((key) => Number.isInteger(value[key])))
    return undefined;
  if (
    Math.abs(value.x) > 100000 ||
    Math.abs(value.y) > 100000 ||
    value.width < minimumWidth ||
    value.height < minimumHeight ||
    value.width > 16384 ||
    value.height > 16384
  )
    return undefined;
  return { x: value.x, y: value.y, width: value.width, height: value.height };
}
function normalize(value) {
  const bounds = rectangle(value?.bounds, 480, 360);
  return bounds
    ? { bounds, fullscreen: value.fullscreen === true, maximized: value.maximized === true }
    : undefined;
}
function read(window) {
  if (!window || window.isDestroyed()) return undefined;
  return normalize({
    bounds: window.getNormalBounds?.() || window.getBounds?.(),
    fullscreen: window.isFullScreen?.(),
    maximized:
      window.isFullScreen?.() && beforeFullscreen.has(window)
        ? beforeFullscreen.get(window)
        : window.isMaximized?.()
  });
}
function apply(window, state) {
  const value = normalize(state);
  if (!value) return;
  window.setBounds(value.bounds);
  if (value.maximized) window.maximize();
  if (value.fullscreen) fullscreen(window, true, value.maximized);
}
function fullscreen(window, enabled, maximized = window.isMaximized?.() === true) {
  if (enabled && !window.isFullScreen()) beforeFullscreen.set(window, maximized);
  window.setFullScreen(enabled);
}
function normalizeCapture(value) {
  const presentation = normalize(value?.presentation);
  const bounds = rectangle(value?.cover?.bounds);
  const png = value?.cover?.png;
  const cover =
    bounds &&
    typeof png === 'string' &&
    png.startsWith('data:image/png;base64,') &&
    png.length < 8 * 1024 * 1024
      ? { bounds, png }
      : undefined;
  return { presentation, cover };
}
async function capture(window, includeImage = true) {
  const presentation = read(window);
  if (!presentation) return {};
  let cover;
  if (includeImage && window.isVisible() && !window.isMinimized()) {
    try {
      let timer;
      let image;
      try {
        image = await Promise.race([
          window.webContents.capturePage(),
          new Promise((resolve) => {
            timer = setTimeout(() => resolve(undefined), 900);
          })
        ]);
      } finally {
        clearTimeout(timer);
      }
      if (!image) return { presentation };
      const size = image.getSize();
      const scale = Math.min(1, 1600 / size.width, 900 / size.height);
      if (scale < 1)
        image = image.resize({
          width: Math.max(1, Math.round(size.width * scale)),
          height: Math.max(1, Math.round(size.height * scale))
        });
      cover = { bounds: window.getContentBounds(), png: image.toDataURL() };
    } catch {
      /* Position transfer can still work if a renderer has stopped. */
    }
  }
  return normalizeCapture({ presentation, cover });
}
module.exports = { normalize, read, apply, capture, normalizeCapture, fullscreen };
