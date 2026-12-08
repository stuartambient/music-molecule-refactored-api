/* global __filename, __dirname */
const process = require('node:process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const console = require('node:console');
if (!process.versions.electron) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-test-profile-'));
  try {
    for (const mode of ['normal', 'flag', 'reuse', 'environment', 'dev', 'msix']) {
      const folder = path.join(root, mode === 'reuse' ? 'flag' : mode);
      fs.mkdirSync(folder, { recursive: true });
      const env = { ...process.env, PROFILE_TEST_ROOT: folder, PROFILE_TEST_MODE: mode };
      delete env.ELECTRON_RUN_AS_NODE;
      delete env.MUSIC_MOLECULE_TEST_PROFILE;
      if (mode === 'environment' || mode === 'dev') env.MUSIC_MOLECULE_TEST_PROFILE = '1';
      const result = require('node:child_process').spawnSync(
        require('electron'),
        [__filename, ...(['flag', 'reuse'].includes(mode) ? ['--test-profile'] : [])],
        { env, stdio: 'inherit', windowsHide: true, timeout: 30000 }
      );
      if (result.error) throw result.error;
      assert.equal(result.status, 0, `${mode} profile failed`);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
} else {
  const { app, BrowserWindow } = require('electron');
  const root = process.env.PROFILE_TEST_ROOT,
    mode = process.env.PROFILE_TEST_MODE;
  const roaming = path.join(root, 'Roaming'),
    productionProfile = path.join(roaming, 'production-profile');
  fs.mkdirSync(productionProfile, { recursive: true });
  app.setPath('appData', roaming);
  app.setPath('userData', productionProfile);
  app.disableHardwareAcceleration();
  const productionData = path.join(root, 'Local', 'Music Molecule Data');
  fs.mkdirSync(productionData, { recursive: true });
  fs.writeFileSync(path.join(productionData, 'music.db'), 'production sentinel');
  fs.writeFileSync(
    path.join(productionProfile, 'preferences.json'),
    '"production settings sentinel"'
  );
  const bundle = path.join(root, 'profile.cjs');
  require('esbuild').buildSync({
    stdin: {
      contents:
        "export {paths} from './src/main/paths.js'; export {dbPath,backupDirectory,openDatabase,closeDB} from './src/main/connection.js'; export {getPreferencesSync,savePreferences} from './src/main/preferences.js';",
      resolveDir: path.resolve(__dirname, '..'),
      loader: 'js'
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    packages: 'external',
    outfile: bundle,
    define: {
      __MUSIC_MOLECULE_TEST_BUILD__: mode === 'msix' ? 'true' : 'false',
      __MUSIC_MOLECULE_MSIX_TEST_BUILD__: mode === 'msix' ? 'true' : 'false',
      'import.meta.env.PROD': mode === 'dev' ? 'false' : 'true',
      'import.meta.env.MODE': JSON.stringify(mode === 'dev' ? 'development' : 'production'),
      'import.meta.env.MAIN_VITE_DB_PATH_DEV': JSON.stringify(
        path.join(productionData, 'music.db')
      ),
      'import.meta.env.MAIN_VITE_DB_BACKUP_DEV': JSON.stringify(productionData)
    }
  });
  process.env.NODE_PATH = path.resolve(__dirname, '../node_modules');
  require('node:module').Module._initPaths();
  app.whenReady().then(async () => {
    let win;
    try {
      const module = require(bundle),
        { paths } = module;
      if (mode === 'normal') {
        assert.equal(paths.testProfile, false);
        assert.equal(module.dbPath, path.join(productionData, 'music.db'));
        assert.equal(paths.userData, productionProfile);
        assert.equal(fs.existsSync(path.join(root, 'Local', 'Music Molecule Test')), false);
      } else {
        const isolated = path.join(root, 'Local', mode === 'msix' ? 'Music Molecule MSIX Test' : 'Music Molecule Test');
        assert.equal(paths.testProfile, true);
        assert.equal(module.dbPath, path.join(isolated, 'music.db'));
        assert.equal(module.backupDirectory, path.join(isolated, 'backups'));
        assert.equal(app.getPath('userData'), path.join(isolated, 'profile'));
        assert.equal(app.getPath('sessionData'), path.join(isolated, 'profile'));
        assert.equal(app.getPath('logs'), path.join(isolated, 'logs'));
        assert.deepEqual(
          module.getPreferencesSync(),
          mode === 'reuse' ? { mainTheme: 'theme-1' } : {}
        );
        assert.equal(await module.savePreferences({ mainTheme: 'theme-1' }), true);
        assert.equal(module.getPreferencesSync().mainTheme, 'theme-1');
        const db = module.openDatabase();
        if (mode !== 'reuse')
          db.exec('CREATE TABLE profile_probe (value); INSERT INTO profile_probe VALUES (42)');
        assert.equal(db.prepare('SELECT value FROM profile_probe').pluck().get(), 42);
        module.closeDB();
      }
      const preload = path.join(root, 'preload.cjs');
      require('esbuild').buildSync({
        entryPoints: [path.resolve(__dirname, '../src/preload/index.js')],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        external: ['electron'],
        outfile: preload
      });
      win = new BrowserWindow({
        show: false,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          preload,
          additionalArguments: paths.testProfile ? ['--test-profile'] : []
        }
      });
      await win.loadURL('data:text/html,<title>Overridden page title</title>');
      assert.equal(
        await win.webContents.executeJavaScript('window.testProfile'),
        paths.testProfile
      );
      if (paths.testProfile) assert.match(win.getTitle(), mode === 'msix' ? /MSIX TEST/ : /TEST PROFILE/);
      else assert.doesNotMatch(win.getTitle(), /TEST PROFILE/);
      assert.equal(
        fs.readFileSync(path.join(productionData, 'music.db'), 'utf8'),
        'production sentinel'
      );
      assert.equal(
        fs.readFileSync(path.join(productionProfile, 'preferences.json'), 'utf8'),
        '"production settings sentinel"'
      );
      console.log(
        `PASS ${mode}: profile paths, settings, catalog and window identity; production sentinels preserved`
      );
      win?.destroy();
      app.exit(0);
    } catch (error) {
      console.error(error);
      win?.destroy();
      app.exit(1);
    }
  });
}
