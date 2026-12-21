import base from './electron.vite.config.mjs';
import { resolve } from 'node:path';
export default {
  ...base,
  main: {
    ...base.main,
    define: {
      ...base.main.define,
      __MUSIC_MOLECULE_STORE_BUILD__: 'true',
      __MUSIC_MOLECULE_BEATDROP_ENABLED__: 'false'
    },
    build: { ...base.main.build, outDir: resolve('out-msix-store/main') }
  },
  preload: {
    ...base.preload,
    build: { ...base.preload.build, outDir: resolve('out-msix-store/preload') }
  },
  renderer: {
    ...base.renderer,
    build: { ...base.renderer.build, outDir: resolve('out-msix-store/renderer') }
  }
};
