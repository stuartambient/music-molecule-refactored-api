export function trayPopupBounds(anchor, area, width = 320, height = 200, displayBounds) {
  width = Math.min(width, area.width);
  height = Math.min(height, area.height);
  let x = Math.round(anchor.x + anchor.width / 2 - width / 2);
  const above = anchor.y - height - 8;
  let y = above >= area.y ? above : anchor.y + anchor.height + 8;
  // Hidden-icons flyouts move the icon's bounds. Use the reserved taskbar edge
  // so automatic, hovered and explicitly opened popups share the same offset.
  if (displayBounds) {
    if (area.y + area.height < displayBounds.y + displayBounds.height)
      y = area.y + area.height - height - 8;
    else if (area.y > displayBounds.y) y = area.y + 8;
    else if (area.x > displayBounds.x) x = area.x + 8;
    else if (area.x + area.width < displayBounds.x + displayBounds.width)
      x = area.x + area.width - width - 8;
  }
  return {
    x: Math.max(area.x, Math.min(x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(y, area.y + area.height - height)),
    width,
    height
  };
}

export function createTrayPopup({
  createWindow,
  loadWindow,
  getAnchor,
  screen,
  registerWindow,
  canShow = () => true,
  onError = () => {},
  timers = { setTimeout, clearTimeout }
}) {
  let window, loading, showTimer, hideTimer;
  let visibilityRevision = 0;
  let trayInside = false,
    popupInside = false,
    disposed = false,
    sticky = false,
    menuOpen = false,
    hoverSuppressed = false,
    keepOpen = false,
    dismissedForMinimize = false;
  let snapshot = {
    title: '',
    artist: '',
    status: 'idle',
    volume: 1,
    request: 0,
    trackId: '',
    canPrevious: false,
    canNext: false,
    theme: 'basic'
  };
  const clear = () => {
    timers.clearTimeout(showTimer);
    timers.clearTimeout(hideTimer);
  };
  const hide = () => {
    visibilityRevision++;
    clear();
    trayInside = false;
    popupInside = false;
    sticky = false;
    if (window && !window.isDestroyed()) window.hide();
  };
  function scheduleHide() {
    timers.clearTimeout(hideTimer);
    hideTimer = timers.setTimeout(() => {
      if (trayInside || popupInside || sticky || menuOpen) return;
      if (window && !window.isDestroyed()) window.hide();
    }, 450);
  }
  async function show(focus = false) {
    const revision = visibilityRevision;
    try {
      if (disposed || !canShow()) return;
      if (!window || window.isDestroyed()) {
        window = createWindow();
        registerWindow(window);
        window.on('blur', () => {
          if (!sticky && !menuOpen && !trayInside) scheduleHide();
        });
        loading = Promise.resolve(loadWindow(window));
      }
      await loading;
      if (
        disposed ||
        !canShow() ||
        revision !== visibilityRevision ||
        (!focus && !trayInside && !popupInside && !sticky) ||
        window.isDestroyed()
      )
        return;
      const anchor = getAnchor();
      const display = screen.getDisplayMatching(anchor);
      window.setBounds(trayPopupBounds(anchor, display.workArea, 320, 200, display.bounds), false);
      window.webContents.send('tray-playback-state', snapshot);
      if (focus) {
        window.show();
        window.focus();
      } else window.showInactive();
      window.moveTop?.();
    } catch (error) {
      hide();
      if (window && !window.isDestroyed()) window.destroy();
      window = null;
      loading = null;
      onError(error);
    }
  }
  function open() {
    if (disposed || !canShow()) return;
    clear();
    // Explicit Show/click holds this popup; the saved preference controls auto-open only.
    sticky = true;
    dismissedForMinimize = false;
    hoverSuppressed = false;
    void show(true);
  }
  function setKeepOpen(enabled) {
    if (keepOpen === enabled) return;
    keepOpen = enabled === true;
    if (!canShow()) return;
    sticky = keepOpen && !dismissedForMinimize;
    if (sticky) void show();
    else if (!trayInside && !popupInside) scheduleHide();
  }
  return {
    update(value) {
      if (typeof value?.keepOpen === 'boolean') setKeepOpen(value.keepOpen);
      snapshot = { ...snapshot, ...value };
      if (window && !window.isDestroyed()) window.webContents.send('tray-playback-state', snapshot);
    },
    getSnapshot: () => snapshot,
    owns: (sender) => !!window && !window.isDestroyed() && sender === window.webContents,
    trayHover(inside) {
      if (disposed) return;
      if (!canShow()) {
        hide();
        return;
      }
      if (!inside) hoverSuppressed = false;
      else if (hoverSuppressed || (keepOpen && dismissedForMinimize)) return;
      trayInside = inside;
      timers.clearTimeout(showTimer);
      if (inside) {
        timers.clearTimeout(hideTimer);
        if (!menuOpen) showTimer = timers.setTimeout(() => void show(), 200);
      } else scheduleHide();
    },
    popupHover(inside) {
      popupInside = inside;
      if (inside) timers.clearTimeout(hideTimer);
      else scheduleHide();
    },
    hide,
    isVisible: () => !!window && !window.isDestroyed() && window.isVisible(),
    open,
    canShow,
    isPinned: () => sticky,
    setKeepOpen,
    onMinimize() {
      hide();
      hoverSuppressed = false;
      dismissedForMinimize = false;
      if (keepOpen && canShow()) {
        sticky = true;
        void show();
      }
    },
    dismiss() {
      dismissedForMinimize = true;
      hoverSuppressed = true;
      hide();
    },
    beginMenu() {
      menuOpen = true;
      clear();
    },
    endMenu() {
      menuOpen = false;
      if (!sticky && !trayInside && !popupInside) scheduleHide();
    },
    destroy() {
      disposed = true;
      clear();
      if (window && !window.isDestroyed()) window.destroy();
      window = null;
    }
  };
}
