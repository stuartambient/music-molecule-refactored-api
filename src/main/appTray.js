import { trayToolTip } from '../shared/trayPlayback.js';

export function createAppTray({
  createTray,
  getWindow,
  name = 'Music Molecule',
  onError = () => {},
  popup,
  createMenu,
  quit = () => {},
  platform
}) {
  let tray;
  let lastTip;
  return {
    start() {
      if (tray) return;
      try {
        tray = createTray();
        const restore = () => {
          popup?.hide();
          const window = getWindow();
          if (!window || window.isDestroyed()) return;
          // Restoring this window retains renderer state, geometry and playback.
          if (window.isMinimized()) window.restore();
          if (!window.isVisible()) window.show();
          window.focus();
        };
        tray.on('click', () => (popup ? popup.open() : restore()));
        tray.on('mouse-enter', () => popup?.trayHover(true));
        tray.on('mouse-leave', () => popup?.trayHover(false));
        const menu = () => {
          const showing = !!popup?.isVisible();
          const available = popup?.canShow?.() ?? true;
          const result = createMenu([
            {
              label: popup ? (showing ? 'Hide popup' : 'Show popup') : 'Show Music Molecule',
              enabled: available,
              click: () => (popup ? (showing ? popup.dismiss() : popup.open()) : restore())
            },
            ...(popup
              ? [
                  {
                    label: 'Keep popup open',
                    type: 'checkbox',
                    checked: !!popup.isPinned?.(),
                    enabled: available,
                    click: (item) => popup.setPinned(item.checked)
                  }
                ]
              : []),
            { type: 'separator' },
            { label: 'Quit', click: quit }
          ]);
          result.once?.('menu-will-close', () => popup?.endMenu());
          return result;
        };
        tray.on('right-click', () => {
          if (!createMenu) return;
          popup?.beginMenu();
          tray.popUpContextMenu(menu());
        });
        // Linux activation differs; retain its native context menu as a fallback.
        if (platform === 'linux' && createMenu) tray.setContextMenu(menu());
        tray.setToolTip(name);
        lastTip = name;
      } catch (error) {
        tray?.destroy();
        tray = null;
        onError(error);
      }
    },
    getBounds() {
      return tray?.getBounds();
    },
    update(snapshot) {
      if (!tray) return;
      popup?.update(
        snapshot || {
          title: '',
          artist: '',
          status: 'idle',
          trackId: '',
          request: 0,
          canNext: false,
          canPrevious: false
        }
      );
      const tip = popup ? name : trayToolTip(snapshot, name);
      if (tip === lastTip) return;
      tray.setToolTip(tip);
      lastTip = tip;
    },
    destroy() {
      popup?.destroy();
      tray?.destroy();
      tray = null;
      lastTip = null;
    }
  };
}
