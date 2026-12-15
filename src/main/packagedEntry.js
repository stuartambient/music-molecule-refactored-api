import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from 'electron';
import { beatdropAvailable } from '../shared/visualizerFeatures.js';

// The auxiliary visualizer must never initialize the catalog, scans or normal MM windows.
if (process.argv.includes('--beatdrop-preview')) {
  if (beatdropAvailable)
    createRequire(import.meta.url)(path.join(process.resourcesPath, 'beatdrop-preview/main.cjs'));
  else app.exit(1);
} else {
  void import('./index.js').catch((error) => {
    console.error(error);
    app.exit(1);
  });
}
