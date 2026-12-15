const { spawn, spawnSync } = require('node:child_process');
const { existsSync } = require('node:fs');
const path = require('node:path');
const presentationTools = require('../shared/visualizerPresentation.cjs');

// Keep the native preview isolated while giving MM ownership of its lifecycle.
function createBeatdropPreviewLauncher({
  enabled,
  entry,
  executable = process.execPath,
  icon,
  packaged = false,
  bundle,
  dataDirectory,
  metadataAddress,
  resolveBundle,
  spawnChild = spawn,
  exists = existsSync,
  startupMs = 30000,
  shutdownMs = 8000
}) {
  let session,
    closing = false,
    stopping,
    lastPresentation,
    captureId = 0;
  function send(child, type, fields = {}) {
    if (child.connected) child.send({ type, ...fields }, () => {});
  }
  async function open(presentation) {
    if (closing) throw new Error('Music Molecule is closing.');
    if (!enabled) throw new Error('BeatDrop is not included in this build.');
    if (session) {
      await session.ready;
      if (session) send(session.child, 'beatdrop-preview-focus');
      return;
    }
    if (stopping) await stopping;
    const activeBundle = resolveBundle ? await resolveBundle() : bundle;
    if (closing) throw new Error('Music Molecule is closing.');
    if (session) {
      await session.ready;
      if (session) send(session.child, 'beatdrop-preview-focus');
      return;
    }
    if (!exists(entry)) throw new Error('The BeatDrop visualizer files are missing.');
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    if (icon) env.MM_BEATDROP_ICON = icon;
    if (activeBundle) env.MM_BEATDROP_BUNDLE = activeBundle;
    if (dataDirectory) env.MM_BEATDROP_DATA = dataDirectory;
    if (metadataAddress) env.MM_BEATDROP_METADATA_ADDRESS = metadataAddress;
    const initial = presentationTools.normalize(presentation) || lastPresentation;
    if (initial) env.MM_BEATDROP_PRESENTATION = JSON.stringify(initial);
    const child = spawnChild(
      executable,
      [...(packaged ? ['--beatdrop-preview'] : [entry]), '--managed-preview'],
      {
        cwd: packaged ? path.dirname(executable) : path.resolve(path.dirname(entry), '../..'),
        env,
        // Electron is the visible UI host. SW_HIDE can suppress its first explicit show().
        windowsHide: false,
        stdio: ['ignore', 'pipe', 'pipe', 'ipc']
      }
    );
    let ready = false,
      detail = '',
      resolveReady,
      rejectReady,
      startupTimer;
    const current = {
      child,
      bundle: activeBundle,
      captures: new Map(),
      ready: new Promise((resolve, reject) => {
        resolveReady = resolve;
        rejectReady = reject;
      })
    };
    session = current;
    current.exited = new Promise((resolve) => {
      let finished = false;
      const finish = (code) => {
        if (finished) return;
        finished = true;
        clearTimeout(startupTimer);
        for (const item of current.captures.values()) {
          clearTimeout(item.timer);
          item.resolve({ presentation: lastPresentation });
        }
        current.captures.clear();
        if (session === current) session = undefined;
        if (!ready)
          rejectReady(
            new Error(
              `BeatDrop could not open${code === null ? '' : ` (exit ${code})`}.${detail ? '\n' + detail : ''}`
            )
          );
        // Electron can omit child 'close' after an explicit IPC disconnect on Windows.
        // The preview has awaited native cleanup before exiting; release its pipe handles too.
        child.stdout?.destroy();
        child.stderr?.destroy();
        if (child.connected) child.disconnect?.();
        resolve();
      };
      child.once('exit', finish);
      child.once('close', finish); // Also covers a spawn error without an exit event.
    });
    child.on('error', rejectReady);
    child.stdout?.resume();
    child.stderr?.on('data', (data) => {
      detail = (detail + data.toString()).slice(-2000);
    });
    child.on('message', (message) => {
      if (session !== current) return;
      if (
        message?.type === 'beatdrop-preview-failed' &&
        !ready &&
        typeof message.message === 'string'
      ) {
        clearTimeout(startupTimer);
        rejectReady(new Error(message.message.slice(0, 2000)));
        return;
      }
      if (message?.type === 'beatdrop-preview-presentation') {
        const captured = presentationTools.normalizeCapture(message.value);
        lastPresentation = captured.presentation || lastPresentation;
        const item = current.captures.get(message.id);
        if (item) {
          clearTimeout(item.timer);
          current.captures.delete(message.id);
          item.resolve(captured);
        }
        return;
      }
      if (message?.type !== 'beatdrop-preview-ready' || ready) return;
      ready = true;
      clearTimeout(startupTimer);
      resolveReady();
    });
    startupTimer = setTimeout(() => {
      rejectReady(
        new Error('BeatDrop is taking too long to open. Close the preview and try again.')
      );
      send(child, 'beatdrop-preview-quit');
      const force = setTimeout(() => child.kill(), shutdownMs);
      current.exited.finally(() => clearTimeout(force));
    }, startupMs);
    await current.ready;
  }
  async function capture(includeImage = true) {
    const current = session;
    if (!current) return { presentation: lastPresentation };
    await current.ready;
    if (session !== current) return { presentation: lastPresentation };
    return new Promise((resolve) => {
      const id = ++captureId;
      const timer = setTimeout(() => {
        current.captures.delete(id);
        resolve({ presentation: lastPresentation });
      }, 1500);
      current.captures.set(id, { resolve, timer });
      send(current.child, 'beatdrop-preview-capture', { id, includeImage });
    });
  }
  function stop() {
    if (stopping) return stopping;
    const current = session;
    if (!current) return Promise.resolve();
    stopping = (async () => {
      send(current.child, 'beatdrop-preview-quit');
      let forced = false;
      const force = setTimeout(() => {
        forced = true;
        current.child.kill();
      }, shutdownMs);
      await current.exited;
      clearTimeout(force);
      if (forced && current.bundle) {
        // A killed Electron host leaves its guard briefly alive to close the native job.
        const deadline = Date.now() + 4500;
        const helper = path.join(current.bundle, 'receiver.exe');
        while (spawnSync(helper, ['--engine-busy'], { windowsHide: true }).status === 1) {
          if (Date.now() >= deadline)
            throw new Error('BeatDrop has not finished shutting down. Try again shortly.');
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
    })().finally(() => {
      stopping = undefined;
    });
    return stopping;
  }
  function close() {
    closing = true;
    return stop();
  }
  return {
    open,
    stop,
    close,
    capture,
    async presentation() {
      return (await capture(false)).presentation;
    },
    isOpen: () => !!session
  };
}

function visualizerMenu({
  visualizer,
  beatdrop,
  beatdropEnabled,
  installBeatdrop,
  installEnabled = true,
  showBeatdrop = true,
  showError
}) {
  const open = (target) => () =>
    void target.open().catch((error) => showError('Visualizer', error.message));
  if (!showBeatdrop)
    return {
      label: 'Visualizer',
      submenu: [{ label: 'Butterchurn…', click: open(visualizer) }]
    };
  return {
    label: 'Visualizer',
    submenu: [
      { label: 'Butterchurn…', click: open(visualizer) },
      { label: 'BeatDrop…', enabled: beatdropEnabled, click: open(beatdrop) },
      { type: 'separator' },
      {
        label: 'Install BeatDrop pack…',
        enabled: installEnabled,
        click: () =>
          void installBeatdrop?.().catch((error) =>
            showError('Install BeatDrop pack', error.message)
          )
      }
    ]
  };
}
module.exports = { createBeatdropPreviewLauncher, visualizerMenu };
