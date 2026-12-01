import base from './electron.vite.config.mjs';
import { resolve } from 'node:path';
export default {
  ...base,
  main: {
    ...base.main,
    define: { ...base.main.define, __MUSIC_MOLECULE_TEST_BUILD__: 'true' },
    build: { ...base.main.build, outDir: resolve('out-test/main') }
  },
  preload: {
    ...base.preload,
    build: { ...base.preload.build, outDir: resolve('out-test/preload') }
  },
  renderer: {
    ...base.renderer,
    build: { ...base.renderer.build, outDir: resolve('out-test/renderer') }
  }
};
