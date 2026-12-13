import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from 'electron';

// The auxiliary visualizer must never initialize the catalog, scans or normal MM windows.
if (process.argv.includes('--beatdrop-preview')) {
  createRequire(import.meta.url)(path.join(process.resourcesPath, 'beatdrop-preview/main.cjs'));
} else {
  void import('./index.js').catch((error) => {
    console.error(error);
    app.exit(1);
  });
}
