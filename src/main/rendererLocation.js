import { is } from '@electron-toolkit/utils';
import process from 'node:process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL, URL } from 'node:url';

// Loading and IPC authorization must agree on the renderer's entry location.
export function rendererEntryUrl(entry) {
  if (is.dev && process.env.ELECTRON_RENDERER_URL)
    return new URL(`${entry}.html`, process.env.ELECTRON_RENDERER_URL.replace(/\/?$/, '/')).href;
  return pathToFileURL(
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../renderer', `${entry}.html`)
  ).href;
}

export function loadWindowRenderer(window, entry) {
  const url = rendererEntryUrl(entry);
  return url.startsWith('file:') ? window.loadFile(fileURLToPath(url)) : window.loadURL(url);
}
