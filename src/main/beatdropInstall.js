import { BrowserWindow, dialog } from 'electron';
export function createBeatdropInstaller({ store, getWindow, stopPreview }) {
  let operation,
    controller,
    choosing = false,
    closed = false;
  async function install(preferredWindow) {
    if (closed || choosing || operation) return operation;
    const owner = preferredWindow || getWindow();
    let selection, confirmed;
    choosing = true;
    try {
      selection = await dialog.showOpenDialog(owner, {
        title: 'Install BeatDrop pack',
        properties: ['openFile'],
        filters: [{ name: 'Music Molecule visualizer pack', extensions: ['mmvisualizer'] }]
      });
      if (selection.canceled || !selection.filePaths[0]) return;
      confirmed = await dialog.showMessageBox(owner, {
        type: 'question',
        title: 'Install BeatDrop pack',
        message: 'Install this BeatDrop visualizer pack?',
        detail:
          'The pack will be verified and installed in your Music Molecule data folder. Music playback can continue.',
        buttons: ['Install', 'Cancel'],
        defaultId: 0,
        cancelId: 1
      });
      if (confirmed.response !== 0) return;
    } finally {
      choosing = false;
    }
    if (closed) return;
    controller = new AbortController();
    operation = (async () => {
      let progress;
      try {
        await stopPreview();
        owner?.setProgressBar(2);
        progress = new BrowserWindow({
          width: 440,
          height: 170,
          parent: owner,
          modal: true,
          show: false,
          resizable: false,
          minimizable: false,
          maximizable: false,
          closable: false,
          autoHideMenuBar: true,
          title: 'Installing BeatDrop',
          webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
        });
        progress.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
        const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{background:#10151c;color:#edf4fa;font:14px 'Segoe UI',sans-serif;padding:18px}strong{font-size:18px}p{color:#acbed0}.bar{height:4px;background:linear-gradient(90deg,#1684eb,#27bbf1,#ff79bd);animation:move 1s ease-in-out infinite alternate}@keyframes move{from{transform:scaleX(.35)}to{transform:scaleX(1)}}</style><strong>Installing BeatDrop…</strong><p>Verifying and unpacking your visualizer pack.</p><div class="bar"></div>`;
        await progress.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
        progress.show();
        const pack = await store.install(selection.filePaths[0], { signal: controller.signal });
        progress.destroy();
        progress = null;
        await dialog.showMessageBox(owner, {
          type: 'info',
          message: 'BeatDrop is ready',
          detail: `Open Visualizer → BeatDrop to use it.${pack.privateTestOnly ? '\nThis preset collection is for private testing; redistribution review is still pending.' : ''}`
        });
      } finally {
        if (progress && !progress.isDestroyed()) progress.destroy();
        if (owner && !owner.isDestroyed()) owner.setProgressBar(-1);
      }
    })().finally(() => {
      operation = undefined;
      controller = undefined;
    });
    return operation;
  }
  return {
    install,
    async close() {
      closed = true;
      controller?.abort();
      await operation?.catch(() => {});
    }
  };
}
