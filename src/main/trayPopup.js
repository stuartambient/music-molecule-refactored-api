export function trayPopupBounds(anchor, area, width = 320, height = 200) {
  width = Math.min(width, area.width);
  height = Math.min(height, area.height);
  const x = Math.max(
    area.x,
    Math.min(Math.round(anchor.x + anchor.width / 2 - width / 2), area.x + area.width - width)
  );
  const above = anchor.y - height - 8;
  const y = above >= area.y ? above : anchor.y + anchor.height + 8;
  return { x, y: Math.max(area.y, Math.min(y, area.y + area.height - height)), width, height };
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
  let trayInside = false,
    popupInside = false,
    disposed = false,
    sticky = false,
    menuOpen = false,
    hoverSuppressed = false;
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
  async function show() {
    try {
      if (disposed || !canShow()) return;
      if (!window || window.isDestroyed()) {
        window = createWindow();
        registerWindow(window);
        window.on('blur', () => {
          if (!sticky && !menuOpen && !trayInside) hide();
        });
        loading = Promise.resolve(loadWindow(window));
      }
      await loading;
      if (
        disposed ||
        !canShow() ||
        (!trayInside && !popupInside && !sticky) ||
        window.isDestroyed()
      )
        return;
      const anchor = getAnchor();
      const display = screen.getDisplayMatching(anchor);
      window.setBounds(trayPopupBounds(anchor, display.workArea), false);
      window.webContents.send('tray-playback-state', snapshot);
      if (sticky) {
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
    sticky = true;
    hoverSuppressed = false;
    void show();
  }
  return {
    update(value) {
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
      else if (hoverSuppressed) return;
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
    setPinned(enabled) {
      if (enabled) open();
      else {
        sticky = false;
        if (!trayInside && !popupInside) scheduleHide();
      }
    },
    dismiss() {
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
