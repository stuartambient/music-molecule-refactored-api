import { BrowserWindow } from 'electron';
export async function showVisualizerTransition(captured, kind, isCancelled = () => false) {
  if (!captured?.cover || isCancelled()) return () => {};
  const { bounds, png } = captured.cover;
  const window = new BrowserWindow({
    ...bounds,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    backgroundColor: '#080d17',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  const label = kind === 'milkdrop' ? 'Butterchurn' : 'BeatDrop';
  const html = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#080d17}img{width:100%;height:100%;object-fit:fill}.label{position:absolute;bottom:18px;left:18px;background:#080d17df;color:#edf4fa;font:13px 'Segoe UI',sans-serif;padding:10px 14px;border-radius:8px;border-bottom:2px solid #27bbf1}</style><img alt="" src="${png}"><div class="label">Switching to ${label}…</div>`;
  try {
    await window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
    if (!window.isDestroyed() && !isCancelled()) window.showInactive();
    else if (!window.isDestroyed()) window.destroy();
  } catch (error) {
    window.destroy();
    throw error;
  }
  return () => {
    if (!window.isDestroyed()) window.destroy();
  };
}
