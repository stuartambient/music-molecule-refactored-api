const { app, BrowserWindow, Menu, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const smoke = process.argv.includes('--smoke-test');
const output = process.argv.find((value) => value.startsWith('--diagnostic-output='))?.slice('--diagnostic-output='.length);
app.setName('MM DPI Probe');
const profile = process.env.MM_DPI_PROBE_PROFILE || path.join(app.getPath('appData'), 'MM DPI Probe');
fs.mkdirSync(path.join(profile, 'Chromium'), { recursive: true });
app.setPath('userData', profile);
app.setPath('sessionData', path.join(profile, 'Chromium'));
app.setAppUserModelId('com.musicmolecule.dpi-probe');
let window;
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  window = new BrowserWindow({
    width: 640, height: 400, useContentSize: true, show: false,
    title: 'MM DPI Probe', backgroundColor: '#101418',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  await window.loadFile(path.join(__dirname, 'index.html'));
  const diagnostic = {
    name: app.getName(), electron: process.versions.electron, chromium: process.versions.chrome,
    packaged: app.isPackaged, profile: app.getPath('userData'),
    displayScaleFactor: screen.getDisplayMatching(window.getBounds()).scaleFactor,
    sandbox: window.webContents.getLastWebPreferences().sandbox,
    contextIsolation: window.webContents.getLastWebPreferences().contextIsolation,
    nodeIntegration: window.webContents.getLastWebPreferences().nodeIntegration,
    windowTitle: window.getTitle()
  };
  if (output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(diagnostic, null, 2));
  }
  if (smoke) app.quit();
  else window.show();
}).catch((error) => { console.error(error); app.exit(1); });
app.on('window-all-closed', () => app.quit());
