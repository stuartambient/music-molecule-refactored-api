import { createEqualizerStore } from './equalizerStore.js';
import { createEqualizerWindow } from './equalizerWindow.js';
import { createAttachedEqualizerWindow } from './attachedEqualizerWindow.js';
import { getRepairBackup, repairBackupSummaries } from './tagRepairBackups.js';
import {
  app,
  shell,
  BrowserWindow,

  /* Notification, */
  Menu,
  dialog,
  protocol,
  Tray,
  nativeImage,
  screen
} from 'electron';
import * as path from 'path';
import crypto from 'node:crypto';
import cron from 'node-cron';
import { logger } from './utility/logger.js';
import { fileURLToPath } from 'url';
import process from 'node:process';
import fs from 'node:fs';
import { pruneBackups } from './utility/utils.js';
import { paths, windowsApplicationId } from './paths.js';
import { createDroppedMusic } from './droppedMusic.js';
import { fileActivationInbox } from './fileActivation.js';
import { prepareExplorerMusic } from './explorerMusic.js';
import { MpvService } from './mpvService.js';
import { createEditorPreviews } from './editorPreview.js';
import { singleTrackEditReason } from '../shared/singleTrackFields.js';
import { mpvExecutable, mpvRuntimeStatus } from './mpvRuntime.js';
import { createWindowManager } from './windowManager.js';
import { createAppTray } from './appTray.js';
import { createVisualizerWindow } from './visualizerWindow.js';
import visualizerSwitch from './visualizerSwitch.cjs';
import { beatdropAvailable } from '../shared/visualizerFeatures.js';
import { showVisualizerTransition } from './visualizerTransition.js';
import previewMetadataBridge from './beatdropPreviewMetadata.cjs';
import beatdropLauncher from './beatdropPreviewLauncher.cjs';
import beatdropStore from './beatdropPackStore.cjs';
import knownBeatdropPacks from './beatdropPacks.json';
import { createBeatdropInstaller } from './beatdropInstall.js';
import beatdropInstallScript from './assets/installBeatdropPack.ps1?asset';
import { createTrayPopup } from './trayPopup.js';
import trayIcon from './assets/tray.png?asset';
import appIcon from './assets/app-icon.png?asset';
import { loadWindowRenderer } from './rendererLocation.js';
import { normalizeMainTheme, normalizeEditorTheme } from '../shared/themePreferences.js';
import mime from 'mime-types';
import { getTrackCover, getEmbeddedTrackArtwork } from './trackCover.js';
import { createStreamingHandler } from './streamingProtocol.js';
import { localFilePath } from './localFilePath.js';
import { trackCoverParents } from './catalogPaths.js';
import { serializePlaylist } from './playlistCatalog.js';
import { albumCoverChoices, selectAlbumCover, pickAlbumCover } from './albumCoverSelection.js';
import createUpdateTagsWorker from './updateTagsWorker?nodeWorker';
import { pendingTagSaveSummary } from './tagSaveJournal.js';
import { createTagSaveQueue } from './tagSaveDelivery.js';
import createUpdateFilesWorker from './updateFilesWorker?nodeWorker';
import { createCatalogUpdate } from './catalogUpdate.js';
import createUpdateFoldersWorker from './updateFoldersWorker?nodeWorker';
import createUpdateCoversWorker from './updateCoversWorker?nodeWorker';
import createUpdateMetadataWorker from './updateMetadataWorker?nodeWorker';
import createLoadPlaylistWorker from './loadPlaylistWorker?nodeWorker';
import createUpdateTagFramesWorker from './updateTagFramesWorker?nodeWorker';
import createRescanTrackErrorWorker from './rescanTrackErrorWorker?nodeWorker';
import { getDB, closeDB, openDatabase, backupDirectory, dbPath } from './connection';
import { repairCatalog } from './catalogStartup.js';
import { createCatalogStartup } from './catalogStartupTask.js';
import createCatalogStartupWorker from './catalogStartupWorker?nodeWorker';
import { registerLibrarySearch } from './librarySearch.js';
import { createStartupWindow } from './startupWindow.js';
import { availableMusicTracks, createMusicAvailabilityCheck } from './musicAvailability.js';
import { createCompactListsWindow } from './compactListsWindow.js';
import { createWindowPresentation } from './windowPresentation.js';
import {
  hardwareAccelerationEnabled,
  mainWindowAlwaysOnTopEnabled,
  displaySettings
} from '../shared/displayPreferences.js';
import { createApplicationRestart } from './applicationRestart.js';
import {
  guardedIpc,
  registerWindowAccess,
  rendererEntryUrl,
  configureIpcCatalog,
  grantArtworkAccess
} from './ipcAccess.js';
import { childDefinitions } from './childWindowDefinitions.js';
import { runUpdateWorker } from './updateWorkerDelivery.js';
import { createScanProgressHub } from './scanProgress.js';
import { createScanCoordinator } from './scanCoordinator.js';
import { createEditorCatalogChanges } from './editorCatalogChanges.js';
import { createScanSchedule } from './scanSchedule.js';
import { createCoverDownloads } from './coverDownloads.js';
import { createTagImagePicker } from './tagImagePicker.js';
import { createFileDialogs } from './fileDialogs.js';
import { downloadCoverFile } from './coverDownloader.js';
/* import { simulateCorruption } from './simulateDbCorruption.js'; */
import { restoreLatestBackup } from './restoreBackup.js';
import { optimizer, is } from '@electron-toolkit/utils';
import searchCover from './folderImageCheck.js';

import { getPreferencesSync, getPreferences, savePreferences } from './preferences.js';
import {
  allTracksByScroll,
  allTracksBySearchTerm,
  allAlbumsByScroll,
  allAlbumsBySearchTerm,
  allCoversByScroll,
  allMissingCoversByScroll,
  filesByAlbum,
  likeTrack,
  isLiked,
  getAllPkeys,
  getAllTracks,
  getRoots,
  updateRoots
} from './sql.js';

import {
  totalTracks,
  topHundredArtists,
  genresWithCount,
  allTracksByArtist,
  allTracksByGenres,
  distinctDirectories,
  allTracksByRoot,
  countTracksByRoot,
  albumsByTopFolder
} from './stats';

// Set the process identity before the splash or any other BrowserWindow exists.
// MSIX already has an identity assigned by Windows; preserve that identity.
if (process.platform === 'win32' && !process.windowsStore)
  app.setAppUserModelId(windowsApplicationId);

configureIpcCatalog(getDB);
const mpvPath = mpvExecutable({ development: is.dev, resources: process.resourcesPath });
const mpvService = new MpvService({ executable: mpvPath });
let equalizerError = '';
const equalizerStore = createEqualizerStore({
  getPreferences,
  savePreferences,
  apply: (settings) => mpvService.setEqualizer(settings),
  onChange: () => {
    equalizerError = '';
    void refreshEqualizerViews().catch(() => {});
  }
});
const readEqualizer = async () => ({
  settings: await equalizerStore.read(),
  engine: getPreferencesSync().playbackBackend || 'builtin',
  theme: normalizeMainTheme(getPreferencesSync().mainTheme),
  available: mpvRuntimeStatus(mpvPath).available,
  error: equalizerError
});
const equalizerWindow = createEqualizerWindow({
  getMainWindow: () => mainWindow,
  read: readEqualizer,
  icon: appIcon
});
const attachedEqualizer = createAttachedEqualizerWindow({
  getMainWindow: () => mainWindow, read: readEqualizer, icon: appIcon,
  getAlwaysOnTop: () => mainWindowAlwaysOnTopEnabled(getPreferencesSync()),
  onHide: () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('attached-equalizer-hidden'); }
});
async function refreshEqualizerViews() {
  await equalizerWindow.refresh();
  await attachedEqualizer.refresh();
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('equalizer-state', await readEqualizer());
}
mpvService.on('equalizer-error', (message) => {
  equalizerError = message;
  void refreshEqualizerViews().catch(() => {});
});
guardedIpc.handle('open-equalizer', () => equalizerWindow.toggle());
guardedIpc.handle('hide-equalizer', () => equalizerWindow.hide());
guardedIpc.handle('set-attached-equalizer', (_event, value) => attachedEqualizer.set(value));
guardedIpc.handle('close-attached-equalizer', (event) => {
  if (event.sender !== attachedEqualizer.getWindow()?.webContents) throw new Error('This is not the attached equalizer.');
  return attachedEqualizer.hide(true);
});
guardedIpc.handle('get-equalizer', readEqualizer);
guardedIpc.handle('update-equalizer', async (_event, command) => {
  await equalizerStore.update(command);
  return readEqualizer();
});

const beatdropPackRoot = is.dev
  ? path.join(app.getPath('userData'), 'development-visualizers', crypto.createHash('sha256').update(app.getAppPath()).digest('hex').slice(0,16), 'beatdrop')
  : path.join(paths.local, 'visualizers', 'beatdrop');
const beatdropPacks = beatdropStore.createBeatdropPackStore({ root: beatdropPackRoot, catalog: knownBeatdropPacks, script: beatdropInstallScript });
const beatdropMetadataAddress = `\\\\.\\pipe\\music-molecule-beatdrop-${crypto.createHash('sha256').update(paths.local).digest('hex').slice(0, 16)}`;
const previewMetadata = previewMetadataBridge.createMetadataPublisher({ enabled: process.platform === 'win32', address: beatdropMetadataAddress });
const editorPreviews = createEditorPreviews({
  createService: () => new MpvService({ executable: mpvPath }),
  getCatalog: getDB,
  getPreferences: getPreferencesSync
});
guardedIpc.handle('editor-preview-load', (event, config) =>
  editorPreviews.load(event.sender, config)
);
guardedIpc.handle('editor-preview-control', (event, command) =>
  editorPreviews.control(event.sender, command)
);
guardedIpc.handle('editor-preview-stop', (event, sessionId) =>
  editorPreviews.stop(event.sender, sessionId)
);
mpvService.on('state', (snapshot) => {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('mpv-state', snapshot);
});
const beatdropEnabled = beatdropAvailable && process.platform === 'win32';
const beatdrop = beatdropLauncher.createBeatdropPreviewLauncher({
  enabled: beatdropEnabled,
  entry: is.dev ? path.join(app.getAppPath(), 'scripts/beatdropPreview/main.cjs') : path.join(process.resourcesPath, 'beatdrop-preview/main.cjs'),
  packaged: !is.dev,
  resolveBundle: () => beatdropPacks.runtime(),
  dataDirectory: path.join(beatdropPackRoot, 'sessions'),
  metadataAddress: beatdropMetadataAddress,
  icon: appIcon
});
const beatdropInstaller = createBeatdropInstaller({ store: beatdropPacks, getWindow: () => mainWindow, stopPreview: () => beatdrop.stop() });
const visualizer = createVisualizerWindow({getMainWindow: () => mainWindow, service:mpvService, icon:appIcon});
const visualizers = visualizerSwitch.createVisualizerSwitch({ milkdrop:visualizer, beatdrop, transition:showVisualizerTransition, onStatus: status => console.log('[visualizer switch]', JSON.stringify(status)) });
guardedIpc.on('visualizer-ready', event => visualizer.rendered(event.sender));
guardedIpc.on('visualizer-frame', (_event, frame) => visualizer.update(frame));
guardedIpc.handle('get-visualizer-state', () => visualizer.snapshot());
// Player-only shortcut uses the same coordinated launch/restore path as the menu.
guardedIpc.handle('open-butterchurn', async () => {
  await visualizers.open('milkdrop');
  return true;
});
guardedIpc.handle('toggle-butterchurn', async () => {
  await visualizers.toggle('milkdrop');
  return visualizer.isOpen();
});
guardedIpc.handle('get-butterchurn-preset', () => getPreferencesSync().butterchurnPreset);
guardedIpc.handle('set-butterchurn-preset', (_event, name) =>
  savePreferences({ butterchurnPreset: name })
);
guardedIpc.on('visualizer-action', (_event, operation) => visualizer.action(operation));
guardedIpc.on('visualizer-style', (_event, style) => visualizer.setStyle(style));
let closingMpv = false;
app.on('before-quit', (event) => {
  if (closingMpv) return;
  closingMpv = true;
  compactLists.close();
  equalizerWindow.close();
  attachedEqualizer.close();
  previewMetadata.close();
  const closingVisualizer = visualizers.close();
  scanSchedule.close();
  appTray.destroy();
  event.preventDefault();
  void Promise.all([mpvService.close(), editorPreviews.close(), closingVisualizer, beatdrop.close(), beatdropInstaller.close()]).finally(() => app.quit());
});
const droppedMusic = createDroppedMusic({ getCatalog: getDB });

mpvService.on('audio-devices', (devices) => {
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('mpv-audio-devices-changed', devices);
});
mpvService.on('resume-check', details => logger.error('mpv long-pause resume diagnostic', details));
mpvService.on('resume-recovery', details => logger.error('mpv stalled after a long pause; reopening its audio output at the held position.', details));
mpvService.on('audio-output-notice', (notice) => {
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('mpv-output-notice', notice);
});
guardedIpc.handle('mpv-audio-devices', () => mpvService.listAudioDevices());

guardedIpc.handle('mpv-status', () => mpvRuntimeStatus(mpvPath));
guardedIpc.handle('mpv-load', async (_event, config) => {
  await equalizerStore.ready();
  return mpvService.load(config, droppedMusic.resolve(config.ids));
});
guardedIpc.handle('mpv-control', (_event, command) =>
  mpvService.control(command.sessionId, command.operation, command.value)
);
guardedIpc.handle('mpv-update-queue', (_event, config) =>
  mpvService.updateQueue(config.sessionId, droppedMusic.resolve(config.ids), config.index)
);
guardedIpc.handle('mpv-stop', (_event, sessionId) => mpvService.stop(sessionId));
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'streaming',
    privileges: {
      stream: true,
      standard: true,
      bypassCSP: true,
      supportFetchAPI: true,
      corsEnabled: true
    }
  },
  {
    scheme: 'cover',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
  }
]);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const hardwareAccelerationAtStartup = hardwareAccelerationEnabled(getPreferencesSync());
if (!hardwareAccelerationAtStartup) app.disableHardwareAcceleration();

function ensurePreferencesFile() {
  const src = path.join(process.resourcesPath, 'preferences.json'); // inside resources/
  const dest = paths.preferences; // userData/preferences.json

  try {
    // only copy if missing in userData
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    if (!fs.existsSync(dest) && fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
      console.log('✅ Copied default preferences to userData folder.');
    }
  } catch (err) {
    console.error('❌ Failed to copy default preferences:', err);
  }
}

const mode = import.meta.env.MODE;

const logDir = paths.testProfile
  ? paths.logs
  : mode === 'production'
    ? path.join(app.getPath('userData'), 'logs')
    : path.join(app.getPath('documents'), 'Music-Molecule', 'logs');

/* console.log('log Directory: ', logDir);

function testWrite() {
  try {
    fs.mkdirSync(logDir, { recursive: true });
    const logFile = path.join(logDir, 'test-write.log');
    const timestamp = new Date().toISOString();

    const line = `${timestamp} | 'test-the-write'\n`;
    fs.appendFileSync(logFile, line);
    console.log('test line written: ', line);
  } catch (err) {
    console.error('Failed to write bad-frame log: ', err);
  }
}

testWrite(); */

const playlistsFolder = paths.playlists;
if (!fs.existsSync(playlistsFolder)) {
  fs.mkdirSync(playlistsFolder, { recursive: true });
}
/* RANDOM ARRAY FOR TRACKS SHUFFLE */
let shuffled = new Array();

process.on('unhandledRejection', (err) => {
  console.error('Unhandled promise rejection:', err);
  logger.error('Unhandled promise rejection', { message: err.message, stack: err.stack });
  if (shouldRestartOnError(err)) {
    console.log('Critical error encountered, restarting app...');
    app.relaunch();
    app.exit(0);
  }
});

function shouldRestartOnError(err) {
  // Define conditions for restarting, e.g., critical errors only
  const criticalErrors = ['CriticalDatabaseFailure', 'FatalWorkerError'];
  return criticalErrors.includes(err.name);
}

// eslint-disable-next-line unused-imports/no-unused-vars, no-unused-vars
const task = (label) => {
  console.log(`Task ran for ${label} at ${new Date().toLocaleString()}`);
};

async function backupDatabase() {
  try {
    const db = getDB();
    fs.mkdirSync(backupDirectory, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupPath = path.join(backupDirectory, `backup-${stamp}.db`);
    await db.backup(backupPath);
    await pruneBackups(backupDirectory, 3);
    console.log('Backup complete:', backupPath);
  } catch (error) {
    console.error('Backup failed:', error);
  }
}

export let theme;
export let mainTheme;
export let editorTheme;
/* export let mainTheme; */

const getTheme = () => {
  console.log('getTheme');
  const preferences = getPreferencesSync();
  theme = preferences?.theme || 'light';
  mainTheme = normalizeMainTheme(preferences?.mainTheme);
  editorTheme = normalizeEditorTheme(preferences?.editorTheme);
  global.currentTheme = mainTheme;
};

const scanSchedule = createScanSchedule({
  cron,
  run: () => updateCatalog(),
  onError: (error) => console.error('Scheduled catalog update failed:', error)
});

const getCurrentSchedule = async () => {
  // Read the persisted snapshot without an async read racing a later schedule save.
  return scanSchedule.replace(getPreferencesSync().schedule ?? {});
};

/* async function backfillTags() {
  try {
    // eslint-disable-next-line no-unused-vars, unused-imports/no-unused-vars
    const workerPath = process.resourcesPath;
    const worker = await createBackfillWorker({ workerData: { batchSize: 20000 } });
    worker
      .on('message', (m) => {
        console.log('backfill Message:', m);
        if (m?.done) worker.terminate();
      })
      .on('error', (err) => console.error('backfill Worker error:', err))
      .on('exit', (code) => {
        if (code !== 0) console.error(`Worker stopped with exit code ${code}`);
      });
    worker.postMessage({ type: 'start' });
  } catch (error) {
    console.error('Worker encountered an error:', error);

    console.log('Handling subsequent code after worker error.');
  }
} */
/* backfillTags(); */

async function changeSemicolonDelimeter() {
  console.log('changeSemiColon');
  try {
    const workerPath = process.resourcesPath;
    const worker = await createUpdateTagFramesWorker({ workerData: { batchSize: 2000 } });
    worker
      .on('message', (msg) => {
        if (msg.progress) {
          console.log('message progress');
        }
        if (msg.type === 'completed') {
          return console.log('Worker finished', msg.stats);
        }
        /* if (m?.done) worker.terminate(); */
      })
      .on('error', (err) => console.error('update tag frames error:', err))
      .on('exit', (code) => {
        if (code !== 0) console.error(`Update Tag Frames Worker stopped with exit code ${code}`);
      })
      .postMessage({ cmd: 'start' });
  } catch (error) {
    console.error('Update Tag Frames Worker encountered an error:', error);

    console.log('Handling subsequent code after worker error.');
  }
}
/* setTimeout(() => changeSemicolonDelimeter(), 3000); */

const scanProgress = createScanProgressHub((snapshot) => {
  if (mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('scan-progress', snapshot);
});
const scanProgressHooks = {
  onStart: (kind) => scanProgress.start(kind),
  onProgress: (id, detail) => scanProgress.update(id, detail),
  onFinish: (id) => scanProgress.finish(id)
};
guardedIpc.handle('get-scan-progress', () => scanProgress.snapshot());
const publishEditorCatalogChanges = createEditorCatalogChanges({
  getEditor: () => getWindow('table-data'), getCatalog: getDB, platform: process.platform
});
const coordinateScan = createScanCoordinator({
  ...scanProgressHooks,
  onChange: (kind, result) => {
    if (kind === 'files') publishEditorCatalogChanges([...result.new, ...result.deleted]);
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send('catalog-changed', kind);
  }
});

function runCatalogScan(kind, target) {
  return coordinateScan({
    kind,
    createWorker: kind === 'files' ? createUpdateFilesWorker : createUpdateFoldersWorker,
    workerData: dbPath,
    target,
    formatResult: kind === 'files' ? getObjectWithLengths : (result) => result
  });
}

const updateCatalog = createCatalogUpdate(runCatalogScan);

export let mainWindow;
const {
  createOrUpdateChildWindow,
  sendToChild,
  getWindowNames,
  getWindow,
  broadcastThemePreferences,
  refreshChildAlwaysOnTop
} = createWindowManager({
  getMainWindow: () => mainWindow,
  getThemePreferences: () => ({ theme, mainTheme, editorTheme }),
  confirmClose: (window) =>
    dialog.showMessageBoxSync(window, {
      type: 'question',
      title: 'Close track editor?',
      message: 'This track has unsaved changes or a save is still running.',
      detail:
        'Closing discards unsaved form changes. A save already submitted may still finish; unfinished saves remain available in Tags.',
      buttons: ['Keep editing', 'Close anyway'],
      defaultId: 0,
      cancelId: 0,
      noLink: true
    }) === 1
});
const windowPresentation = createWindowPresentation(() => mainWindow, getPreferencesSync);
const compactLists = createCompactListsWindow({
  getOwner: () => mainWindow,
  getWorkArea: (bounds) => screen.getDisplayMatching(bounds).workArea,
  getWorkAreas: () => screen.getAllDisplays().map(display=>display.workArea),
  createWindow: () =>
    new BrowserWindow({
      width: 440,
      height: 500,
      parent: mainWindow,
      modal: false,
      alwaysOnTop: mainWindow.isAlwaysOnTop(),
      backgroundColor: '#101315',
      minWidth: 290,
      minHeight: 240,
      frame: false,
      show: false,
      skipTaskbar: true,
      resizable: true,
      minimizable: false,
      maximizable: false,
      icon: appIcon,
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        additionalArguments: ['--window-role=lists', '--mainTheme=' + mainTheme],
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false
      }
    }),
  register: (window) => {
    registerWindowAccess(window, 'lists', rendererEntryUrl('index'));
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  },
  load: (window) => loadWindowRenderer(window, 'index'),
  onAction: (request) => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send('companion-lists-action', request);
  },
  onHide: () => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send('companion-lists-hidden');
  },
  onLoading: (loading) => {
    if (mainWindow && !mainWindow.isDestroyed())
      mainWindow.webContents.send('companion-lists-loading', loading);
  }
});
guardedIpc.on('companion-lists-state', (_event, patch, ack) => compactLists.publish(patch, ack));
guardedIpc.on('companion-lists-ready', (event) => compactLists.ready(event.sender));
guardedIpc.on('companion-lists-action', (event, request) =>
  compactLists.action(event.sender, request)
);
guardedIpc.on('companion-lists-hide', (event) => compactLists.hide(event.sender));
guardedIpc.on('companion-lists-dock', (event, docked) =>
  compactLists.setDocked(event.sender, docked)
);
guardedIpc.on('companion-lists-maximize', (event) => compactLists.toggleMaximized(event.sender));
const fileDialogs = createFileDialogs({
  dialog,
  getWindows: () => [
    mainWindow, compactLists.getWindow(), equalizerWindow.getWindow(), attachedEqualizer.getWindow(),
    ...getWindowNames().map(getWindow)
  ],
  restoreAlwaysOnTop: () => {
    windowPresentation.refreshAlwaysOnTop();
    compactLists.refreshAlwaysOnTop();
    refreshChildAlwaysOnTop();
    equalizerWindow.refreshPin();
    attachedEqualizer.refreshPin();
  }
});
const trayPopup = createTrayPopup({
  canShow: () => !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isMinimized(),
  createWindow: () =>
    new BrowserWindow({
      width: 320,
      height: 200,
      frame: false,
      show: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      backgroundColor: '#101418',
      autoHideMenuBar: true,
      webPreferences: {
        preload: path.join(__dirname, '../preload/trayPopup.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
        backgroundThrottling: false
      }
    }),
  loadWindow: (window) => loadWindowRenderer(window, 'trayPopup'),
  registerWindow: (window) => {
    window.setAlwaysOnTop(true, process.platform === 'win32' ? 'pop-up-menu' : 'floating');
    registerWindowAccess(window, 'tray', rendererEntryUrl('trayPopup'));
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  },
  getAnchor: () => {
    const bounds = appTray.getBounds();
    if (bounds?.width && bounds?.height) return bounds;
    const area = screen.getPrimaryDisplay().workArea;
    return { x: area.x + area.width - 24, y: area.y + area.height, width: 20, height: 20 };
  },
  screen,
  onError: (error) => console.error('Unable to show tray playback:', error.message)
});
const appTray = createAppTray({
  createTray: () =>
    new Tray(nativeImage.createFromPath(trayIcon).resize({ width: 20, height: 20 })),
  getWindow: () => mainWindow,
  popup: trayPopup,
  platform: process.platform,
  createMenu: (items) => Menu.buildFromTemplate(items),
  quit: () => app.quit(),
  name: paths.testProfile ? 'Music Molecule — TEST PROFILE' : 'Music Molecule',
  onError: (error) => console.error('Unable to create tray icon:', error.message)
});
guardedIpc.on('update-tray-playback', (_event, snapshot) => {
  appTray.update(snapshot);
  previewMetadata.update(snapshot);
});
guardedIpc.handle('get-tray-playback', () => trayPopup.getSnapshot());
guardedIpc.on('tray-popup-hover', (event, inside) => {
  if (trayPopup.owns(event.sender)) trayPopup.popupHover(inside);
});
guardedIpc.on('tray-playback-command', (event, command) => {
  if (trayPopup.owns(event.sender) && mainWindow && !mainWindow.isDestroyed())
    mainWindow.webContents.send('tray-playback-command', command);
});
let recWindow;
let startupWindow;

function showWhenReady(window) {
  window.once('ready-to-show', () => {
    window.show();
    if (startupWindow && !startupWindow.isDestroyed()) startupWindow.destroy();
    startupWindow = null;
    if (window === mainWindow && recWindow && !recWindow.isDestroyed()) recWindow.close();
  });
}

export function createRecoveryWindow() {
  recWindow = new BrowserWindow({
    frame: true,
    show: false,
    resizable: false,
    width: 520,
    height: 360,
    alwaysOnTop: true,
    autoHideMenuBar: true,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      additionalArguments: [
        `--mainTheme=${mainTheme}`,
        '--window-role=recovery',
        ...(paths.testProfile ? ['--test-profile'] : [])
      ],
      sandbox: true,
      webSecurity: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  registerWindowAccess(recWindow, 'recovery', rendererEntryUrl('index'));
  showWhenReady(recWindow);

  // Load the same app URL — StartupGuard handles rendering the right UI
  loadWindowRenderer(recWindow, 'index');

  return recWindow;
}

guardedIpc.on('window-action', (event, action) => {
  console.log('window action: ', action);
  switch (action) {
    case 'close':
      mainWindow.close();
      break;
    case 'minimize':
      mainWindow.minimize();
      break;
    case 'maximize':
      if (!mainWindow.isMaximizable()) break;
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.setMaximumSize(4000, 4000);
        mainWindow.maximize();
      }
      break;
    default:
      console.warn('Unknown window action:', action);
  }
});

function createWindow() {
  // Create the browser window.
  mainWindow = new BrowserWindow({
    frame: false,
    useContentSize: true,
    transparent: true,
    alwaysOnTop: mainWindowAlwaysOnTopEnabled(getPreferencesSync()),
    show: false,
    icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      additionalArguments: [
        `--mainTheme=${mainTheme}`,
        '--window-role=main',
        ...(paths.testProfile ? ['--test-profile'] : [])
      ],
      sandbox: true,
      webSecurity: true,
      contextIsolation: true,
      nodeIntegration: false
      /* additionalArguments: [`--mainTheme=${mainTheme}`] */
      /* nodeIntegration: true */
    }
  });

  registerWindowAccess(mainWindow, 'main', rendererEntryUrl('index'));
  compactLists.attach(mainWindow);
  mainWindow.on('always-on-top-changed', refreshChildAlwaysOnTop);
  showWhenReady(mainWindow);
  // The independent editor and cover-search windows belong to this app session.
  mainWindow.webContents.on('did-start-navigation', (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) {
      compactLists.close();
      fileActivationInbox.disconnect();
      appTray.update(null);
      previewMetadata.update(null);
      void mpvService.stop(mpvService.session?.sessionId);
    }
  });
  mainWindow.webContents.on('render-process-gone', () => {
    compactLists.close();
    fileActivationInbox.disconnect();
    appTray.update(null);
    previewMetadata.update(null);
    void mpvService.stop(mpvService.session?.sessionId);
  });
  mainWindow.once('closed', () => {
    appTray.destroy();
    app.quit();
  });
  mainWindow.on('minimize', () => trayPopup.onMinimize());
  mainWindow.on('restore', () => {
    trayPopup.hide();
    windowPresentation.refreshAlwaysOnTop();
    compactLists.refreshAlwaysOnTop();
  });
  mainWindow.on('show', () => {
    if (!mainWindow.isMinimized()) trayPopup.hide();
    windowPresentation.refreshAlwaysOnTop();
    compactLists.refreshAlwaysOnTop();
  });
  appTray.start();

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url);
    return { action: 'deny' };
  });

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  loadWindowRenderer(mainWindow, 'index');
  return mainWindow;
}

/* function launchDevTools() {
  try {
    const bin = process.platform === 'win32' ? 'react-devtools.cmd' : 'react-devtools';

    const binPath = path.join(app.getAppPath(), 'node_modules', '.bin', bin);
    console.log('binPath: ', binPath);
    const bat = spawn(binPath, { shell: true });
    bat.unref(); // don't tie Electron lifecycle to DevTools
  } catch (e) {
    console.error('devtools error: ', e.message);
  }
} */

/* launchDevTools(); */

const initializeCatalogInBackground = createCatalogStartup({
  createWorker: createCatalogStartupWorker,
  workerData: { dbPath, backupDirectory },
  closeDatabase: closeDB,
  openDatabase,
  registerSearch: registerLibrarySearch
});
let databaseStatus = { ok: false, error: 'The music catalog is starting.' };
let repairResult;
let restoreResult;
let normalAppStarted = false;

function startNormalApp() {
  if (normalAppStarted) return;
  createWindow();
  normalAppStarted = true;
  void backupDatabase();
  getCurrentSchedule().catch((error) => console.error('Unable to load update schedule:', error));
}

// Native window/taskbar icons also need the application identity in development.
app.on('browser-window-created', (_event, window) => window.setIcon(appIcon));

app
  .whenReady()
  .then(async () => {
    startupWindow = await createStartupWindow({
      alwaysOnTop: mainWindowAlwaysOnTopEnabled(getPreferencesSync())
    });
    console.log('is music-molecule handled?', await protocol.isProtocolHandled('streaming'));
    console.log('is app handled?', await protocol.isProtocolHandled('cover'));

    protocol.handle(
      'streaming',
      createStreamingHandler({
        onError: (error) => console.error('Audio stream failed:', error.message)
      })
    );

    protocol.handle('cover', async (request) => {
      try {
        const filePath = path.normalize(localFilePath(request.url, 'cover'));

        await fs.promises.access(filePath);

        // Determine the MIME type based on the file extension
        const mimeType = mime.lookup(filePath) || 'application/octet-stream';

        // Read the file content
        const fileContent = await fs.promises.readFile(filePath);

        // Return the file content as a response with the appropriate MIME type
        return new Response(fileContent, { headers: { 'Content-Type': mimeType } });
      } catch (err) {
        console.error('Error accessing file:', err.message);
        throw new Error('FILE_NOT_FOUND');
      }
    });

    ensurePreferencesFile();
    getTheme();
    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window));

    databaseStatus = await initializeCatalogInBackground();
    if (closingMpv) return;
    if (databaseStatus.ok) startNormalApp();
    else createRecoveryWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length) return;
      if (databaseStatus.ok) createWindow();
      else createRecoveryWindow();
    });
  })
  .catch((error) => {
    if (startupWindow && !startupWindow.isDestroyed()) startupWindow.destroy();
    if (error.name === 'StartupCancelled') {
      app.quit();
      return;
    }
    console.error('Application startup failed:', error);
    dialog.showErrorBox('Music Molecule could not start', error.message);
    app.quit();
  });

// Quit when all windows are closed, except on macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

guardedIpc.handle('artwork-view', (event, enabled) => {
  if (event.sender !== mainWindow?.webContents) return false;
  return windowPresentation.setArtwork(enabled === true);
});

async function completeRecovery(event) {
  if (normalAppStarted || event.sender !== recWindow?.webContents) return;
  databaseStatus = await initializeCatalogInBackground();
  if (closingMpv || event.sender.isDestroyed()) return;
  if (databaseStatus.ok) startNormalApp();
  else event.sender.send('recovery-error', databaseStatus.error);
}

guardedIpc.on('recovery-complete', completeRecovery);
guardedIpc.on('app-restart', completeRecovery);

guardedIpc.handle('db-check', () => databaseStatus);

guardedIpc.handle('db-repair', (event) => {
  if (event.sender !== recWindow?.webContents) {
    return { fixed: false, error: 'Database repair is available from the recovery window.' };
  }
  if (databaseStatus.repairable === false) return { fixed: false, error: databaseStatus.error };
  repairResult ??= Promise.resolve().then(() => {
    const result = repairCatalog();
    databaseStatus = {
      ok: result.fixed,
      error: result.error,
      ...(result.repairable === false ? { repairable: false, code: result.code } : {})
    };
    return result;
  });
  return repairResult;
});

guardedIpc.handle('db-restore', (event) => {
  if (event.sender !== recWindow?.webContents) {
    return { restored: false, error: 'Database restore is available from the recovery window.' };
  }
  if (databaseStatus.repairable === false) return { restored: false, error: databaseStatus.error };
  if (!restoreResult) {
    restoreResult = restoreLatestBackup().finally(() => {
      restoreResult = null;
    });
  }
  return restoreResult;
});

guardedIpc.handle('get-roots', async () => {
  const rootFolders = await getRoots();
  return rootFolders;
});

guardedIpc.handle('update-roots', async (event, roots) => {
  try {
    if (scanProgress.snapshot().length || tagSaveQueue.isBusy())
      throw new Error('Wait for current catalog updates and tag saves to finish before changing music folders.');
    const update = updateRoots(roots);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('catalog-changed', 'files');
      mainWindow.webContents.send('catalog-changed', 'folders');
    }
    return update;
  } catch (error) {
    console.error(error.message);
    throw error;
  }
});

guardedIpc.handle('pick-folder', async (event) => {
  const result = await fileDialogs.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
    properties: ['openDirectory', 'multiSelections']
  });
  return result.filePaths; // array of absolute folder paths
});

guardedIpc.handle('get-folder-path', (event, folderName) => {
  /*  console.log('folderName: ', folderName); */
  return path.resolve(folderName);
});

/* guardedIpc.handle('select-folder', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory']
  });

  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0]; 
  } else {
    return null; 
  }
}); */

guardedIpc.handle('update-catalog', (event) => {
  void updateCatalog(event.sender).catch((error) =>
    console.error('Catalog update failed:', error)
  );
});

function getObjectWithLengths(obj) {
  return {
    new: Array.isArray(obj.new) ? obj.new.length : 0,
    deleted: Array.isArray(obj.deleted) ? obj.deleted.length : 0,
    nochange: obj.nochange,
    skippedRoots: obj.skippedRoots
  };
}



guardedIpc.handle('update-meta', () => {
  runUpdateWorker(
    createUpdateMetadataWorker,
    dbPath,
    mainWindow?.webContents,
    'metadata',
    'meta-error',
    { ...scanProgressHooks, onChange: (result) =>
      publishEditorCatalogChanges((result.details?.modified || []).map((file) => file.id)) }
  );
});

guardedIpc.handle('update-covers', () => {
  runUpdateWorker(
    createUpdateCoversWorker,
    dbPath,
    mainWindow?.webContents,
    'covers',
    'covers-error'
  );
});

guardedIpc.handle('get-tracks', async (event, ...args) => {
  if (args[1] === '') {
    const alltracks = await allTracksByScroll(args[0], args[2], args[3]);
    return alltracks;
  } else if (args[1]) {
    const alltracks = await allTracksBySearchTerm(args[0], args[1], args[2], args[3]);
    return alltracks;
  }
});

guardedIpc.handle('get-albums', async (event, ...args) => {
  if (args[1] === '') {
    const allAlbums = await allAlbumsByScroll(args[0], args[2]);
    return allAlbums;
  } else {
    const allAlbums = await allAlbumsBySearchTerm(args[0], args[1], args[2]);
    return allAlbums;
  }
});

/* guardedIpc.handle('get-album', async (_, args) => {
  const album = getAlbum(args);
  return album;
});
 */
guardedIpc.handle('get-album-tracks', async (event, args) => {
  //console.log('get-album-tracks');
  const allAlbumTracks = await filesByAlbum(args);
  //console.log('album-tracks: ', allAlbumTracks);
  return allAlbumTracks;
});

guardedIpc.handle('check-track-availability', async (_event, file) => {
  return createMusicAvailabilityCheck()(file);
});

const prepareIncomingMusic = (files, event) =>
  prepareExplorerMusic(files, {
    expandFolders: true,
    prepareAudio: (audio) => droppedMusic.prepare(audio),
    readPlaylist: (file) => readPlaylistTracks({ data: [file] }, event)
  });

guardedIpc.handle('prepare-dropped-files', (event, files) => prepareIncomingMusic(files, event));

guardedIpc.handle('prepare-music-tracks', async (_event, request) => {
  const tracks = request.album !== undefined ? filesByAlbum(request.album) : request.tracks;
  const result = await availableMusicTracks(tracks);
  return request.inspect ? { ...result, catalogTracks: tracks } : result;
});

const getRoot = (currentDir) => trackCoverParents(currentDir, getRoots());

guardedIpc.handle('get-cover', (_event, track) => getTrackCover(track, { getRoot, searchCover }));
guardedIpc.handle('get-tag-artwork', async (_event, id, image) => {
  const track = getDB().prepare('SELECT audiotrack FROM "audio-tracks" WHERE track_id = ?').get(id);
  if (!track) throw new Error('This track is no longer in the catalog.');
  if (image) {
    const info = await fs.promises.stat(image);
    if (!info.isFile() || info.size > 20 * 1024 * 1024)
      throw new Error('Choose an artwork file smaller than 20 MB.');
    return fs.promises.readFile(image);
  }
  return getEmbeddedTrackArtwork(track.audiotrack);
});

guardedIpc.on('screen-mode', (event, ...args) => {
  if (event.sender === mainWindow?.webContents) {
    compactLists.setCompactMode(['mini', 'mini-expanded', 'mini-equalizer', 'mini-expanded-equalizer'].includes(args[0]));
    windowPresentation.setMode(args[0]);
    compactLists.refreshAlwaysOnTop();
  }
});

guardedIpc.handle('update-like', async (event, ...args) => {
  try {
    const likeBtn = await likeTrack(args[0]);
    if (likeBtn[1] === 0) {
      return mainWindow.webContents.send('track-liked', `${args[0]}`);
    } else if (likeBtn[1] === 1) {
      return mainWindow.webContents.send('track-like-removed', `${args[0]}`);
    }
  } catch (error) {
    console.error('Error updating like:', error);
  }
});

guardedIpc.handle('is-liked', async (event, arg) => {
  const checkIsLiked = await isLiked(arg);
  return checkIsLiked;
});

guardedIpc.handle('total-tracks-stat', async () => {
  const totals = await totalTracks();
  const totalCounts = {
    albums: totals.albumsInfo['COUNT(*)'],
    tracks: totals.tracksInfo['COUNT(*)']
  };
  return totalCounts;
});

guardedIpc.handle('artists-by-num-tracks', async () => {
  const artistList = await topHundredArtists();
  return artistList; /* .slice(1); */
});

const editorLoadReceipts = new Map();
let editorTrackLoadVersion = 0;
guardedIpc.on('tag-data-loaded', (event, requestId) => {
  const pending = editorLoadReceipts.get(requestId);
  if (pending?.editor.webContents === event.sender) pending.resolve();
});

guardedIpc.on('tag-load-started', (event, requestId) => {
  const pending = editorLoadReceipts.get(requestId + ':progress');
  if (pending?.editor.webContents === event.sender) pending.resolve();
});

function waitForEditorLoad(requestId, editor, phase = 'rows') {
  const key = phase === 'progress' ? requestId + ':progress' : requestId;
  let timer, closed;
  const ready = new Promise((resolve, reject) => {
    editorLoadReceipts.set(key, { editor, resolve, reject });
    closed = () => reject(new Error('The tag editor closed before loading finished.'));
    editor.once('closed', closed);
    timer = setTimeout(
      () => reject(new Error('The tag editor did not finish loading. Please try again.')),
      phase === 'progress' ? 15000 : 300000
    );
  });
  return ready.finally(() => {
    clearTimeout(timer);
    editor.removeListener('closed', closed);
    editorLoadReceipts.delete(key);
  });
}

function openWindowAndSendData(queryResults, listType, requestId, root, value) {
  if (
    !sendToChild('table-data', {
      listType,
      results: queryResults,
      selection: { listType, value },
      ...(root ? { root } : {}),
      ...(requestId ? { requestId } : {})
    })
  ) {
    throw new Error('The metadata editor window is not open.');
  }
}

guardedIpc.handle('get-tracks-by-category', async (event, obj) => {
  const { listType, value, requestId } = obj;
  const loadVersion = ++editorTrackLoadVersion;
  for (const pending of editorLoadReceipts.values())
    pending.reject(new Error('A newer editor selection replaced this load.'));
  /*  console.log('-----> ', listType, value); */
  try {
    if (listType === 'root-tracks') {
      const editor = getWindow('table-data');
      if (!editor || editor.isDestroyed()) throw new Error('The tag editor is not open.');
      const count = countTracksByRoot(value);
      const progressShown = requestId ? waitForEditorLoad(requestId, editor, 'progress') : null;
      progressShown?.catch(() => {});
      sendToChild('table-data', { listType, root: value, requestId, loading: true, count });
      if (progressShown) await progressShown;
      if (loadVersion !== editorTrackLoadVersion)
        return { ok: false, message: 'A newer editor selection replaced this load.' };
    }
    let tracks;
    switch (listType) {
      case 'artist-tracks': {
        tracks = await allTracksByArtist(value);
        break;
      }
      case 'genre-tracks': {
        tracks = await allTracksByGenres(value);
        break;
      }
      case 'album-tracks': {
        tracks = await filesByAlbum(value);
        break;
      }
      case 'root-tracks': {
        tracks = await allTracksByRoot(value);
        break;
      }
      default:
        return;
    }
    if (loadVersion !== editorTrackLoadVersion)
      return { ok: false, message: 'A newer editor selection replaced this load.' };
    const editor = getWindow('table-data');
    if (!editor || editor.isDestroyed()) throw new Error('The tag editor is not open.');
    openWindowAndSendData(tracks || [], listType, requestId, listType === 'root-tracks' ? value : undefined, value);
    if (requestId) await waitForEditorLoad(requestId, editor);
    if (!event.sender.isDestroyed()) event.sender.send('tracks-loaded', `${listType}-loaded`);
    return { ok: true };
  } catch (err) {
    console.error(err.message);
    editorLoadReceipts.get(requestId + ':progress')?.reject(err);
    if (listType === 'root-tracks' && loadVersion === editorTrackLoadVersion)
      sendToChild('table-data', { listType, root: value, requestId, loadError: err.message });
    return { ok: false, message: err.message };
  }
});

guardedIpc.handle('distinct-directories', async () => {
  try {
    const dirs = await distinctDirectories();
    return dirs;
  } catch (e) {
    console.log(e.message);
  }
});

/* guardedIpc.handle('get-tracks-by-root', async (event, root, listType) => {
  try {
    const rootTracks = await allTracksByRoot(root);
    await openWindowAndSendData(rootTracks, listType);
  } catch (e) {
    console.error(e.message);
  }
}); */

guardedIpc.handle('check-for-open-table', async (event, name) => {
  const names = await getWindowNames();
  if (names.includes(name)) {
    return true;
  }
  return false;
});

guardedIpc.on('clear-table', () => {
  const targetWindow = getWindow('table-data');
  /* targetWindow.webContents.send('clear-table', 'clear'); */
  targetWindow?.webContents.send('reset-table');
});

guardedIpc.handle('get-albums-by-root', async (event, dirs) => {
  const results = await albumsByTopFolder(dirs);
  return results;
});

guardedIpc.handle('genres-stat', async () => {
  const genres = await genresWithCount();
  return genres;
});

/* guardedIpc.handle('folders-stat', async (event, dirs) => {
  const folders = await foldersWithCount(dirs);
  return folders;
}); */

async function readPlaylistTracks(options, event, requestId) {
  const result = await new Promise((resolve, reject) => {
    const worker = createLoadPlaylistWorker({
      workerData: { dbPath, ...options, progress: Boolean(requestId) }
    });

    let replied = false;
    worker.on('message', (msg) => {
      if (msg.progress) {
        if (!event.sender.isDestroyed())
          event.sender.send('playlist-load-progress', {
            ...msg.progress,
            requestId,
            tracks: droppedMusic.adopt(msg.progress.tracks)
          });
        return;
      }
      replied = true;
      if (msg.error) reject(new Error(msg.error));
      else resolve(msg.data);
    });
    worker.on('error', reject);
    worker.on('exit', (code) => {
      if (code !== 0 || !replied)
        reject(new Error(`Playlist worker stopped without a result (exit ${code}).`));
    });

    worker.postMessage(''); // optional trigger
  });
  return { ...result, tracks: droppedMusic.adopt(result.tracks) };
}

guardedIpc.handle('explorer-open-ready', (event) => {
  if (event.sender !== mainWindow?.webContents) return false;
  const restore = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.moveTop();
    mainWindow.focus();
  };
  fileActivationInbox.connect((request) => {
    if (event.sender.isDestroyed()) return;
    restore();
    event.sender.send('explorer-open', request);
  }, restore);
  return true;
});
guardedIpc.handle('load-explorer-files', (event, requestId) => {
  if (event.sender !== mainWindow?.webContents) throw new Error('The main player is unavailable.');
  const request = fileActivationInbox.takeRequest(requestId);
  return prepareIncomingMusic(request.files, event).then((result) => ({
    ...result,
    mode: request.mode,
    folders: request.folders === true
  }));
});

guardedIpc.handle('load-liked-tracks', (event, requestId) =>
  readPlaylistTracks({ kind: 'liked' }, event, requestId)
);

guardedIpc.handle('open-playlist', async (event, requestId) => {
  const open = await fileDialogs.showOpenDialog(mainWindow, {
    defaultPath: playlistsFolder,
    properties: ['openFile'],
    filters: [{ name: 'Playlist', extensions: ['m3u'] }]
  });
  if (open.canceled) return 'action cancelled';
  return readPlaylistTracks({ data: open.filePaths }, event, requestId);
});

guardedIpc.handle('save-playlist', async (_, args) => {
  try {
    const save = await fileDialogs.showSaveDialog(mainWindow, {
      defaultPath: playlistsFolder,
      filters: [{ name: 'Playlist', extensions: ['m3u'] }]
    });

    if (save.canceled) {
      return 'Action cancelled';
    }

    const playlistContent = serializePlaylist(args);

    fs.writeFileSync(save.filePath, playlistContent, { flag: 'w' });

    await dialog.showMessageBox(mainWindow, {
      message: `Saved playlist: ${path.basename(save.filePath)}`,
      buttons: ['OK']
    });

    return 'Playlist saved successfully';
  } catch (error) {
    console.error('Error saving playlist:', error);
    return 'Failed to save playlist';
  }
});

/* guardedIpc.handle('get-playlists', async () => {
  const playlistsStats = [];
  const playlists = await fs.promises.readdir(playlistsFolder);
  for await (const pl of playlists) {
    let tmp = await fs.promises.stat(`${playlistsFolder}\\${pl}`);
    if (tmp) {
      playlistsStats.push({ name: pl, createdon: convertToUTC(tmp.birthtimeMs) });
    }
  }
  return playlists;
}); */

/* guardedIpc.handle('get-temp-path', async () => {
  return app.getPath('temp');
}); */

/* guardedIpc.handle('homepage-playlists', async (_m, ...args) => {
  const [type, value] = args;
  switch (type) {
    case 'edit':
      const editplfile = await fs.promises.readFile(`${playlistsFolder}\\${value}`, {
        encoding: 'utf8'
      });
      break;
    case 'delete':
      const delplfile = await fs.promises.unlink(`${playlistsFolder}\\${value}`);
      break;
    case 'play':
    default:
      return;
  }
}); */

guardedIpc.handle('get-covers', async (_, ...args) => {
  //console.log('get-covers: ', args);
  let albums;

  if (args[3] === 'missing-covers') {
    albums = await allMissingCoversByScroll(args[0], args[2], args[1], args[4]);
  } else {
    albums = await allCoversByScroll(args[0], args[2], args[1], args[4]);
  }
  return albums;
});

const shuffle = (array) => {
  const shuffledArray = [...array];
  for (let i = shuffledArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledArray[i], shuffledArray[j]] = [shuffledArray[j], shuffledArray[i]];
  }
  return shuffledArray;
};

guardedIpc.handle('set-shuffled-tracks-array', async () => {
  shuffled = [];
  const primaryKeysArray = getAllPkeys();
  shuffled = shuffle(primaryKeysArray);
});

guardedIpc.handle('get-shuffled-tracks', async (_, args) => {
  console.log('get shuffled tracks', args);
  const offset = args;
  const limit = 200;
  try {
    const start = offset * limit;
    const end = start + limit - 1;

    const fifty = shuffled.slice(start, end + 1);
    const tracks = getAllTracks(fifty);
    return tracks;
  } catch (err) {
    console.log(err.message);
  }
});

const tagSaveQueue = createTagSaveQueue({
  createWorker: createUpdateTagsWorker,
  onChange: (result, sender) => {
    if (result.outcomes?.some((file) => (['rebuild', 'repair', 'read-recovery', 'restore'].includes(file.operation) && file.success) || file.catalog?.status === 'error_recorded')) {
      for (const name of ['table-data', 'track-card']) {
        const editor = getWindow(name);
        if (editor && !editor.isDestroyed() && editor.webContents !== sender)
          editor.webContents.send('updated-tags', result);
      }
    } else publishEditorCatalogChanges(result.res.files.map((row) => row.audiotrack), sender);
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('catalog-tracks-updated', result.res.files);
      mainWindow.webContents.send('updated-tags', 'updated-tags');
    }
  }
});
const queueTagSave = (event, data, mode = 'save') =>
  tagSaveQueue({
    workerPath: dbPath,
    data,
    mode,
    logDir,
    target: event.sender
  });

guardedIpc.handle('get-pending-tag-saves', () => pendingTagSaveSummary(getDB()));
guardedIpc.handle('get-tag-repair-backups', async () => {
  const records = repairBackupSummaries(getDB());
  const available = await Promise.all(records.map(async record => {
    try { const info = await fs.promises.lstat(record.backupPath); return info.isFile() && !info.isSymbolicLink() ? record : null; }
    catch { return null; }
  }));
  return available.filter(Boolean);
});
guardedIpc.handle('restore-track-backup', async (event, id) => {
  const record = getRepairBackup(getDB(), id);
  if (!record || record.audiotrack !== record.file_path) throw new Error('No original repair backup is available for this track.');
  const answer = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
    type: 'warning', title: 'Restore original file',
    message: 'Replace this file with its original repair backup?',
    detail: `${record.file_path}\n\nOriginal backup: ${record.backup_path}\n\nAny tag edits saved since the repair will be replaced. A verified safety copy of the current file will be retained beside it. Unsaved editor drafts are kept. The catalog will be refreshed from the restored original; its Track Error may return.`,
    buttons: ['Cancel', 'Restore original'], defaultId: 0, cancelId: 0, noLink: true
  });
  if (answer.response !== 1) return { cancelled: true };
  const current = getRepairBackup(getDB(), id);
  if (!current || current.updated_at !== record.updated_at || current.backup_path !== record.backup_path || current.audiotrack !== record.file_path)
    throw new Error('The repair backup changed. Review it again before restoring.');
  return queueTagSave(event, [{ track_id: id, id: record.file_path, updates: {}, backupRevision: record.updated_at, backupPath: record.backup_path }], 'restore');
});

guardedIpc.handle('update-tags', (event, data) => {
  if (getWindow('track-card')?.webContents === event.sender) {
    if (data.length !== 1) throw new Error('The track card saves one track at a time.');
  }
  const lookup = getDB().prepare('SELECT * FROM "audio-tracks" WHERE track_id = ?');
  for (const edit of data) {
    const reason = singleTrackEditReason(lookup.get(edit.track_id));
    if (reason) throw new Error(reason);
  }
  return queueTagSave(event, data);
});
guardedIpc.handle('retry-tag-saves', (event, trackId) => queueTagSave(event, trackId ? [{ track_id: trackId }] : [], 'recover'));

const requestTagRecovery = (mode) => async (event, id) => {
  const lookup = () => getDB().prepare('SELECT * FROM "audio-tracks" WHERE track_id = ?').get(id);
  const row = lookup();
  if (!row || !/\.mp3$/i.test(row.audiotrack)) throw new Error('Tag recovery is currently available for cataloged MP3 files only.');
  if (!row.error && !pendingTagSaveSummary(getDB()).some((file) => file.track_id === id))
    throw new Error('Tag recovery is available after a track error or unfinished tag save.');
  const repairing = mode === 'repair';
  const answer = await dialog.showMessageBox(BrowserWindow.fromWebContents(event.sender), {
    type: repairing ? 'question' : 'warning',
    title: repairing ? 'Repair tags — keep metadata and artwork' : 'Last resort — remove and rebuild tags',
    message: repairing ? 'Repair this file while keeping all metadata and embedded artwork?' : 'Remove all tags and embedded artwork from this file?',
    detail: `${row.audiotrack}\n\n${repairing
      ? 'Verified zero padding or a leading block before a fully validated, independently starting MP3 stream can be removed. Existing tags, embedded artwork and audio must remain byte-for-byte identical. Your unsaved edits are kept. If repair cannot be verified, a bounded read-only search may recover metadata/audio information into the catalog. The file stays unchanged and its Track Error/editing restriction remains.'
      : 'Try Repair tags first. This last-resort option creates blank tags and removes all metadata and embedded artwork. Unsaved edits will be discarded if recovery succeeds.'} A physical repair or rebuild replaces any previous unfinished-save record and keeps a full original backup beside the file. Read-only recovery leaves existing unfinished-save records intact and needs no new backup.`,
    buttons: ['Cancel', repairing ? 'Repair and keep tags' : 'Remove and rebuild tags'], defaultId: 0, cancelId: 0,
    noLink: true
  });
  if (answer.response !== 1) return { cancelled: true };
  if (lookup()?.audiotrack !== row.audiotrack) throw new Error('The catalog entry changed. Open the track again.');
  return queueTagSave(event, [{ track_id: id, id: row.audiotrack, updates: {} }], mode);
};
guardedIpc.handle('repair-track-tags', requestTagRecovery('repair'));
guardedIpc.handle('rebuild-track-tags', requestTagRecovery('rebuild'));

guardedIpc.handle('forget-tag-save', (_event, record) =>
  tagSaveQueue({ workerPath: dbPath, data: [record], mode: 'forget', logDir, target: null })
);

guardedIpc.handle('rescan-track-error', (event, track, id) => {
  const sender = event.sender;
  const sendResult = (result) => {
    if (!sender.isDestroyed()) sender.send('rescanned-track', result);
  };

  sendResult({ status: 'starting', id });
  return new Promise((resolve) => {
    let completed = false;
    let workerResult;
    const finish = (result) => {
      if (completed) return;
      completed = true;
      sendResult(result);
      if (result.rescanned) publishEditorCatalogChanges([result.rescanned.audiotrack], sender);
      resolve(result);
    };
    const fail = (error) => finish({ id, processed: track, success: false, error });

    try {
      const worker = createRescanTrackErrorWorker({ workerData: { track, id, dbPath } });
      worker.on('message', (message) => {
        if (message.type === 'completed') workerResult = message.result;
        if (message.type === 'fatal') fail(message.error);
      });
      worker.once('error', (error) => fail(error.message));
      worker.once('exit', (code) => {
        if (code !== 0) fail(`Rescan worker stopped with exit code ${code}.`);
        else if (workerResult) finish(workerResult);
        else fail('Rescan worker exited without returning a result.');
      });
      worker.postMessage({ cmd: 'start' });
    } catch (error) {
      fail(error.message);
    }
  });
});

guardedIpc.on('show-context-menu', (event, id, type, path = undefined) => {
  const commandTarget = compactLists.owns(event.sender) ? mainWindow.webContents : event.sender;
  const context = { id, type, path };
  const template = [];
  console.log('show-context-menu for cover: ', id, type);

  // Add items based on the 'type'
  if (type === 'files') {
    template.push(
      {
        label: 'Add Track to Playlist',
        click: () =>
          commandTarget.send('context-menu-command', { command: 'add-track-to-playlist', context })
      },
      { type: 'separator' },
      {
        label: 'Edit Track Metadata',
        click: () =>
          commandTarget.send('context-menu-command', { command: 'edit-track-metadata', context })
      }
    );
  }

  if (type === 'folder') {
    template.push(
      {
        label: 'Add Album to Playlist',
        click: () =>
          commandTarget.send('context-menu-command', { command: 'add-album-to-playlist', context })
      },
      { type: 'separator' },
      {
        label: 'Open Album Folder',
        click: () =>
          commandTarget.send('context-menu-command', { command: 'open-album-folder', context })
      }
    );
  }

  if (type === 'playlist') {
    template.push({
      label: 'Remove from Playlist',
      click: () =>
        commandTarget.send('context-menu-command', { command: 'remove-from-playlist', context })
    });
    if (!droppedMusic.isTemporary(id)) {
      template.push(
        { type: 'separator' },
        {
          label: 'Edit Track Metadata',
          click: () =>
            commandTarget.send('context-menu-command', { command: 'edit-track-metadata', context })
        }
      );
    }
  }

  if (type === 'cover') {
    console.log('cover called');
    const customLabel = id === 'cover-search-alt' ? 'Save Image' : 'Select Image';
    template.push({
      label: customLabel,
      click: () => commandTarget.send('context-menu-command', 'save image')
    });
  }

  if (type === 'tag-context-menu') {
    template.push({ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectall' });
  }

  if (type === 'picture') {
    /*  const fileIndex = id.path.lastIndexOf('/');
    const strEnd = id.path.substring(0, fileIndex); */
    template.push(
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectall' },
      {
        label: `Get image for single track`,
        click: () => commandTarget.send('context-menu-command', { type: 'single-track', params: id })
      },
      {
        label: 'Select image from folder for single track',
        click: () =>
          commandTarget.send('context-menu-command', { type: 'search-folder-single', params: id })
      }
    );
  }

  if (type === 'form-picture') {
    template.push(
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { role: 'selectall' },
      {
        label: `Get image for selected tracks`,
        click: () =>
          event.sender.send('form-menu-command', {
            type: 'form-search-online',
            params: 'all-tracks'
          })
      },
      {
        label: 'Select image from folder for selected tracks',
        click: () =>
          event.sender.send('form-menu-command', {
            type: 'form-search-folder',
            params: 'search-folder-all-tracks'
          })
      }
    );
  }

  if (type === 'menu') {
    template.push(
      beatdropLauncher.visualizerMenu({
        visualizer: { open: () => visualizers.open('milkdrop') }, beatdrop: { open: () => visualizers.open('beatdrop') }, beatdropEnabled: beatdropEnabled && !!beatdropPacks.installed(),
        showBeatdrop: beatdropAvailable, installEnabled: beatdropEnabled, installBeatdrop: () => beatdropInstaller.install(BrowserWindow.fromWebContents(event.sender)),
        showError: (title, message) => { if (!closingMpv) dialog.showErrorBox(title, message); }
      }),
      {
        label: 'Settings…',
        click: () => event.sender.send('hamburger-menu-command', 'settings')
      },
      {
        label: 'Update folders and files',
        click: () => event.sender.send('hamburger-menu-command', 'update-catalog')
      },
      {
        label: 'Update Covers',
        click: () => event.sender.send('hamburger-menu-command', 'update-covers')
      },
      {
        label: 'Catalog report',
        click: () => event.sender.send('hamburger-menu-command', 'update-meta')
      },
      { type: 'separator' },
      {
        label: 'Menu help…',
        click: () => event.sender.send('hamburger-menu-command', 'menu-help')
      }
    );
  }

  // Create and show the context menu
  const menu = Menu.buildFromTemplate(template);
  menu.popup(BrowserWindow.fromWebContents(event.sender));
});

guardedIpc.handle('get-album-cover-choices', (_event, folder) =>
  albumCoverChoices(getDB(), folder)
);
guardedIpc.handle('select-album-cover', (_event, folder, image) =>
  selectAlbumCover(getDB(), folder, image)
);

guardedIpc.handle('pick-album-cover', (event, folder) =>
  pickAlbumCover(getDB(), folder, async () => {
    const result = await fileDialogs.showOpenDialog(BrowserWindow.fromWebContents(event.sender), {
      title: 'Choose local album cover',
      defaultPath: folder,
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'] }]
    });
    return result.canceled || event.sender.isDestroyed() ? null : result.filePaths[0];
  })
);

guardedIpc.handle('show-album-cover-menu', (event, path, folder) => {
  console.log('show-album-cover-menu');
  const template = [
    {
      label: 'add album to playlist',
      click: () => {
        return event.sender.send('album-menu', {
          menuoption: 'add album to playlist',
          path,
          folder
        });
      }
    },
    { type: 'separator' },
    {
      label: 'open album folder',
      click: () => {
        return event.sender.send('album-menu', { menuoption: 'open album folder', path, folder });
      }
    },
    { type: 'separator' },
    {
      label: 'Choose album cover…',
      click: () =>
        event.sender.send('album-menu', { menuoption: 'choose album cover', path, folder })
    },
    {
      label: 'cover search',
      click: () => {
        return event.sender.send('album-menu', { menuoption: 'cover search', path, folder });
      }
    }
  ];
  const menu = Menu.buildFromTemplate(template);
  menu.popup(BrowserWindow.fromWebContents(event.sender));
});

guardedIpc.handle('show-text-input-menu', (event) => {
  try {
    const targetWindow = BrowserWindow.fromWebContents(event.sender);

    if (!targetWindow) {
      throw new Error('Target window not found');
    }

    const inputMenu = Menu.buildFromTemplate([
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      { type: 'separator' },
      { role: 'selectall' }
    ]);

    inputMenu.popup(targetWindow);
  } catch (error) {
    console.error('Error showing input menu:', error);
  }
});

guardedIpc.handle('open-track-editor', async (event, id) => {
  const track = getDB().prepare('SELECT * FROM "audio-tracks" WHERE track_id = ?').get(id);
  if (!track) throw new Error('This track is no longer in the catalog.');
  await createOrUpdateChildWindow(
    'track-card',
    'single-track',
    { ...childDefinitions['track-card'], show: false, resizable: true },
    { listType: 'single-track', results: track },
    BrowserWindow.fromWebContents(event.sender)
  );
});
let tagCoverOwner;
guardedIpc.handle('show-child', async (event, args) => {
  console.log('show-child: ', 'hit');
  const { name, data } = args;
  if (name === 'cover-search-alt-tags') tagCoverOwner = event.sender;
  const winConfig = { ...childDefinitions[name], show: false, resizable: true };
  const opener = BrowserWindow.fromWebContents(event.sender);
  await createOrUpdateChildWindow(name, data.listType, winConfig, data, opener);
});

const coverDownloads = createCoverDownloads({
  dialog: fileDialogs,
  windowForSender: (sender) => BrowserWindow.fromWebContents(sender),
  downloadFile: downloadCoverFile,
  getEditor: () =>
    tagCoverOwner
      ? tagCoverOwner.isDestroyed()
        ? undefined
        : BrowserWindow.fromWebContents(tagCoverOwner)
      : getWindow('table-data'),
  temporaryDirectory: () => app.getPath('temp'),
  onStaged: grantArtworkAccess
});

function coverRequestAllowed(event, name) {
  const window = getWindow(name);
  return window?.webContents === event.sender && event.senderFrame === event.sender.mainFrame;
}

guardedIpc.handle('download-file', (event, fileUrl, folder) =>
  coverRequestAllowed(event, 'cover-search-alt')
    ? coverDownloads.save(event.sender, fileUrl, folder)
    : { status: 'error', message: 'This window cannot request a cover download.' }
);

guardedIpc.handle('download-tag-image', (event, fileUrl, filePath, delayDownload = true) =>
  coverRequestAllowed(event, 'cover-search-alt-tags')
    ? coverDownloads.stage(event.sender, fileUrl, filePath, delayDownload)
    : { status: 'error', message: 'This window cannot request tag artwork.' }
);

const pickTagImage = createTagImagePicker({
  dialog: fileDialogs,
  windowForSender: (sender) => BrowserWindow.fromWebContents(sender),
  grantArtworkAccess
});
guardedIpc.handle('select-image-from-folder', (event, files, delayed = false) =>
  pickTagImage(event.sender, files, delayed)
);

/* guardedIpc.handle('refresh-cover', async (event, ...args) => {
  const [file, filepath] = args;
  const imgurl = url.pathToFileURL(file).href;
   const imageobj = { img: imgurl.href }; 

  BrowserWindow.fromId(mainWindow.id).webContents.send('refresh-home-cover', filepath, imgurl);
}); */

guardedIpc.on('open-album-folder', async (_, path) => {
  console.log('path: ', path);
  /* console.log('open-album-folder'); */
  try {
    if (!(await fs.promises.stat(path)).isDirectory())
      throw new Error('The selected location is not a folder.');
    return shell.openPath(path);
  } catch (error) {
    console.error(error.message);
  }
});

guardedIpc.handle('get-preferences-sync', () => {
  /* console.log('sync-called'); */
  const prefs = getPreferencesSync();
  return prefs;
});

guardedIpc.handle('get-display-settings', () =>
  displaySettings(getPreferencesSync(), hardwareAccelerationAtStartup)
);
const restartApplication = createApplicationRestart({
  app,
  development: is.dev,
  getBlockReason: () => {
    if (getWindowNames().some((name) => childDefinitions[name]?.preload === 'metadataEditing'))
      return 'Finish or close your open tag editors before restarting. Your edits have been left open.';
    if (tagSaveQueue.isBusy())
      return 'A tag save or catalog refresh is still running. Wait for it to finish, then restart.';
    if (scanProgress.snapshot().length)
      return 'A catalog update is still running. Wait for it to finish, then restart.';
    return '';
  }
});
guardedIpc.handle('restart-application', restartApplication);

guardedIpc.handle('get-preferences', async () => {
  try {
    const prefs = await getPreferences();
    return prefs;
  } catch (e) {
    console.log('get preferences error: ', e);
  }
});

guardedIpc.handle('save-preferences', async (event, preferences) => {
  console.log('---------> save-preferences', preferences);
  try {
    const saveResults = await savePreferences(preferences);
    if (preferences.playbackBackend || preferences.mainTheme)
      void refreshEqualizerViews().catch(() => {});
    if (!saveResults) throw new Error('Preferences could not be saved.');
    if (Object.hasOwn(preferences, 'mainWindowAlwaysOnTop')) {
      windowPresentation.refreshAlwaysOnTop();
      compactLists.refreshAlwaysOnTop();
      attachedEqualizer.refreshPin();
    }
    if (Object.hasOwn(preferences, 'schedule')) {
      await getCurrentSchedule();
    }
    if (preferences.theme || preferences.mainTheme || preferences.editorTheme) {
      getTheme();
      if (preferences.mainTheme && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('main-theme-updated');
      }
      broadcastThemePreferences({ mainTheme, editorTheme });
    }

    return saveResults;
  } catch (error) {
    console.error(error);
    return false;
  }
});

/* guardedIpc.handle('send-track-notification', async (event, track) => {
  console.log('track-----> : ', track);
  new Notification({ title: track.title || 'Now Playing', body: `Artist: ${track.artist}` }); 
  new Notification({ title: track.title, body: track.body, icon: track.icon }).show();
});
 */
