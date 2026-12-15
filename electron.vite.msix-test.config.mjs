import base from './electron.vite.test.config.mjs';
import { resolve } from 'node:path';
export default {
  ...base,
  main: {
    ...base.main,
    define: { ...base.main.define, __MUSIC_MOLECULE_MSIX_TEST_BUILD__: 'true', __MUSIC_MOLECULE_BEATDROP_ENABLED__: 'false' },
    build: { ...base.main.build, outDir: resolve('out-msix-test/main') }
  },
  preload: { ...base.preload, build: { ...base.preload.build, outDir: resolve('out-msix-test/preload') } },
  renderer: { ...base.renderer, build: { ...base.renderer.build, outDir: resolve('out-msix-test/renderer') } }
};
