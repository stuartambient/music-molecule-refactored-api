import process from 'node:process';
import { setTimeout, clearTimeout } from 'node:timers';
import {
  anchoredCompanionBounds,
  planCompanionDock,
  restoreDetachedBounds,
  compactListsStartingSize
} from '../shared/companionLists.js';
import { applyWindowAlwaysOnTop } from './windowOnTop.js';
export function createCompactListsWindow({
  createWindow,
  getOwner,
  getWorkArea,
  getWorkAreas = (bounds) => [getWorkArea(bounds)],
  platform = process.platform,
  load,
  register,
  onAction,
  onHide,
  onLoading = () => {},
  scheduleWarmup = (callback) => setTimeout(callback, 250),
  cancelWarmup = clearTimeout
}) {
  let window,
    active = false,
    epoch = 0,
    state = {},
    ack = 0,
    ready = false;
  let docked = true;
  let presentationCompact = null;
  let dockSide = null;
  let detachedBounds = null;
  let applyingBounds = false;
  let warmup = null;
  let reportedLoading = false;
  const reportLoading = () => {
    const loading = active && !ready;
    if (loading === reportedLoading) return;
    reportedLoading = loading;
    onLoading(loading);
  };
  const cancelPreparation = () => {
    if (warmup !== null) cancelWarmup(warmup);
    warmup = null;
  };
  let size = { ...compactListsStartingSize };
  const send = (patch = state, full = true) => {
    if (ready && window && !window.isDestroyed())
      window.webContents.send('companion-lists-state', {
        state: patch,
        full,
        active,
        epoch,
        ack,
        docked,
        maximized: window.isMaximized()
      });
  };
  const refreshAlwaysOnTop = () => {
    const owner = getOwner();
    if (!window || window.isDestroyed() || !owner || owner.isDestroyed()) return;
    // A matching boolean does not establish the Windows stacking level after
    // ShowWindow, maximize/restore, or changes to native window styles.
    applyWindowAlwaysOnTop(window, owner.isAlwaysOnTop());
  };
  const applyBounds = (bounds) => {
    const old = window.getBounds();
    if (!Object.keys(bounds).some((key) => old[key] !== bounds[key])) return;
    const previous = applyingBounds;
    applyingBounds = true;
    try {
      window.setBounds(bounds, false);
    } finally {
      applyingBounds = previous;
    }
  };
  const updateActivity = () => {
    const next = !!(
      presentationCompact !== false &&
      state.minimalmode &&
      state.player &&
      state.miniModePlaylist &&
      (!state.companionSuspended || !docked)
    );
    const changed = next !== active;
    if (changed) {
      active = next;
      epoch++;
    }
    return changed;
  };
  const changeDocked = (value) => {
    if (docked === value) return;
    if (value) {
      docked = true;
      applyingBounds = true;
      const finish = () => {
        size = { ...compactListsStartingSize };
        window.setMaximizable(false);
        updateActivity();
        if (state.companionSuspended) dockSide = null;
        else fitDock();
        applyingBounds = false;
        refreshAlwaysOnTop();
        send();
        syncVisibility();
      };
      if (window.isMaximized()) {
        window.once('unmaximize', finish);
        window.unmaximize();
      } else finish();
    } else {
      docked = false;
      updateActivity();
      window.setMaximizable(true);
      detachedBounds = window.getBounds();
      const bounds = window.getBounds();
      size = { width: bounds.width, height: bounds.height };
      refreshAlwaysOnTop();
      send({}, false);
    }
  };
  const fitDock = () => {
    const owner = getOwner();
    if (!owner || owner.isDestroyed() || !window || window.isDestroyed()) return;
    const current = owner.getBounds(),
      plan = planCompanionDock(current, size, getWorkAreas(current));
    const previous = applyingBounds;
    applyingBounds = true;
    try {
      dockSide = plan.side;
      size = { width: plan.bounds.width, height: plan.bounds.height };
      if (plan.owner.x !== current.x || plan.owner.y !== current.y)
        owner.setBounds(plan.owner, false);
      applyBounds(plan.bounds);
    } finally {
      applyingBounds = previous;
    }
  };
  const position = () => {
    if (!docked || !ready || !active || state.companionSuspended) return;
    const owner = getOwner();
    if (!owner || owner.isDestroyed() || !window || window.isDestroyed()) return;
    if (!dockSide) {
      fitDock();
      return;
    }
    applyBounds(anchoredCompanionBounds(owner.getBounds(), size, dockSide));
  };
  const movePairFromLists = (bounds) => {
    const owner = getOwner();
    if (!owner || owner.isDestroyed() || state.companionSuspended) return;
    const current = owner.getBounds();
    const target = anchoredCompanionBounds(current, size, dockSide || 'right');
    const x = current.x + bounds.x - target.x;
    const y = current.y + bounds.y - target.y;
    if (x !== current.x || y !== current.y) owner.setBounds({ ...current, x, y }, false);
    position();
  };
  const syncVisibility = () => {
    const owner = getOwner();
    if (!window || window.isDestroyed() || !owner) return;
    if (active && owner.isVisible() && !owner.isMinimized() && ready) {
      if (docked) position();
      else if (!window.isVisible() && detachedBounds && !window.isMaximized()) {
        applyBounds(restoreDetachedBounds(detachedBounds, getWorkArea(detachedBounds)));
        detachedBounds = window.getBounds();
      }
      const showing = !window.isVisible();
      if (showing) window.showInactive();
      if (showing || window.isAlwaysOnTop() !== owner.isAlwaysOnTop()) refreshAlwaysOnTop();
    } else window.hide();
    reportLoading();
  };
  const ensureWindow = () => {
    cancelPreparation();
    if (window) return;
    window = createWindow();
    register(window);
    ready = false;
    window.setMaximizable(!docked);
    window.on('show', refreshAlwaysOnTop);
    window.on('focus', refreshAlwaysOnTop);
    window.on('maximize', () => {
      refreshAlwaysOnTop();
      send({}, false);
    });
    window.on('unmaximize', () => {
      if (applyingBounds) return;
      if (!docked) detachedBounds = window.getBounds();
      refreshAlwaysOnTop();
      send({}, false);
    });
    window.on('will-move', (event, bounds) => {
      if (!docked || !ready || !active || applyingBounds) return;
      // Windows permits cancelling the native child move and moving the pair
      // instead. Other platforms synchronize after the native move event.
      if (platform === 'win32') {
        event.preventDefault();
        movePairFromLists(bounds);
      }
    });
    window.on('move', () => {
      if (applyingBounds || !ready || !active || window.isMaximized()) return;
      const bounds = window.getBounds();
      if (docked) {
        // Windows handles user drags in will-move; ignore native constraint
        // notifications and programmatic following here.
        if (platform === 'win32') return;
        const owner = getOwner();
        if (!owner || owner.isDestroyed()) return;
        const target = anchoredCompanionBounds(owner.getBounds(), bounds, dockSide || 'right');
        // A title-bar move keeps the pair attached. Only Detach releases it.
        if (bounds.x !== target.x || bounds.y !== target.y) {
          if (bounds.width !== size.width || bounds.height !== size.height) {
            size = { width: bounds.width, height: bounds.height };
            position();
            return;
          }
          movePairFromLists(bounds);
        }
      }
      if (!docked) detachedBounds = bounds;
    });
    window.on('resize', () => {
      if (applyingBounds || window.isMaximized()) return;
      const { width, height } = window.getBounds();
      size = { width, height };
      if (docked) position();
      else detachedBounds = window.getBounds();
    });
    window.on('close', (event) => {
      event.preventDefault();
      active = false;
      reportLoading();
      epoch++;
      window.hide();
      send();
      onHide();
    });
    window.webContents.on('render-process-gone', () => {
      ready = false;
      active = false;
      reportLoading();
      onHide();
      window.destroy();
      window = undefined;
    });
    const loading = window;
    Promise.resolve(load(window)).catch((error) => {
      console.error('Unable to open Compact Lists:', error.message);
      if (window !== loading) return;
      active = false;
      ready = false;
      reportLoading();
      window.destroy();
      window = undefined;
      onHide();
    });
  };
  const canPrepare = () => {
    const owner = getOwner();
    return (
      presentationCompact !== false &&
      state.minimalmode &&
      state.player &&
      !state.companionSuspended &&
      owner &&
      !owner.isDestroyed() &&
      owner.isVisible() &&
      !owner.isMinimized()
    );
  };
  const prepareLater = () => {
    if (!canPrepare()) {
      cancelPreparation();
      return;
    }
    if (window || active || warmup !== null) return;
    // Let the Compact resize/paint finish before starting another renderer.
    warmup = scheduleWarmup(() => {
      warmup = null;
      if (!canPrepare()) return;
      try {
        ensureWindow();
        syncVisibility();
      } catch (error) {
        console.error('Unable to prepare Compact Lists:', error.message);
      }
    });
  };
  const ownerVisibilityChanged = () => {
    syncVisibility();
    refreshAlwaysOnTop();
    prepareLater();
  };
  return {
    getWindow: () => window,
    refreshAlwaysOnTop,
    setCompactMode(compact) {
      presentationCompact = compact;
      if (!compact) cancelPreparation();
      const changed = updateActivity();
      if (active) ensureWindow();
      send(changed ? state : {}, changed);
      syncVisibility();
      reportLoading();
      if (compact) prepareLater();
    },
    owns: (sender) => !!window && !window.isDestroyed() && window.webContents === sender,
    attach(owner) {
      owner.on('move', position);
      owner.on('resize', position);
      owner.on('focus', refreshAlwaysOnTop);
      for (const event of ['show', 'hide', 'minimize', 'restore', 'always-on-top-changed'])
        owner.on(event, ownerVisibilityChanged);
      owner.once('closed', () => {
        cancelPreparation();
        active = false;
        reportLoading();
        if (window && !window.isDestroyed()) window.destroy();
        window = undefined;
      });
    },
    publish(patch, acknowledged) {
      state = { ...state, ...patch };
      ack = acknowledged;
      const changed = updateActivity();
      if (active) ensureWindow();
      else prepareLater();
      send(changed ? state : patch, changed);
      syncVisibility();
    },
    ready(sender) {
      if (this.owns(sender)) {
        ready = true;
        send();
        syncVisibility();
      }
    },
    action(sender, request) {
      if (this.owns(sender) && active && request.epoch === epoch) onAction(request);
    },
    setDocked(sender, value) {
      if (this.owns(sender) && active) changeDocked(value);
    },
    toggleMaximized(sender) {
      if (!this.owns(sender) || !active || docked) return;
      if (window.isMaximized()) window.unmaximize();
      else {
        detachedBounds = window.getBounds();
        window.maximize();
      }
    },
    hide(sender) {
      if (this.owns(sender)) window.close();
    },
    close() {
      cancelPreparation();
      docked = true;
      presentationCompact = null;
      dockSide = null;
      detachedBounds = null;
      state = {};
      ack = 0;
      ready = false;
      epoch++;
      active = false;
      reportLoading();
      if (window && !window.isDestroyed()) window.destroy();
      window = undefined;
    }
  };
}
