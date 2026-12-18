import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileActivationInbox, registerFileActivation } from './fileActivation.js';
import { app } from 'electron';
import { beatdropAvailable } from '../shared/visualizerFeatures.js';

// The auxiliary visualizer must never initialize the catalog, scans or normal MM windows.
if (process.argv.includes('--beatdrop-preview')) {
  if (beatdropAvailable)
    createRequire(import.meta.url)(path.join(process.resourcesPath, 'beatdrop-preview/main.cjs'));
  else app.exit(1);
} else {
  void (async () => {
    const { paths } = await import('./paths.js');
    if (!app.isPackaged && !paths.testProfile) {
      // Separate checkout locks/caches from production without moving its catalog or preferences.
      const profile = path.join(
        app.getPath('appData'),
        'music-molecule',
        'development-profiles',
        createHash('sha256').update(app.getAppPath()).digest('hex').slice(0, 16)
      );
      fs.mkdirSync(profile, { recursive: true });
      app.setPath('userData', profile);
      app.setPath('sessionData', profile);
    }
    if (!registerFileActivation(app, fileActivationInbox)) {
      app.exit(0);
      return;
    }
    await import('./index.js');
  })().catch((error) => {
    console.error(error);
    app.exit(1);
  });
}
