import base from './electron.vite.test.config.mjs';
import { resolve } from 'node:path';
export default {
  ...base,
  main: {
    ...base.main,
    define: { ...base.main.define, __MUSIC_MOLECULE_BEATDROP_TEST_BUILD__: 'true' },
    build: {
      ...base.main.build,
      outDir: resolve('out-test/beatdrop/main'),
      rollupOptions: {
        ...base.main.build.rollupOptions,
        input: { index: resolve('src/main/packagedEntry.js') },
        output: { chunkFileNames: '[name]-[hash].js' }
      }
    }
  },
  preload: {
    ...base.preload,
    build: { ...base.preload.build, outDir: resolve('out-test/beatdrop/preload') }
  },
  renderer: {
    ...base.renderer,
    build: { ...base.renderer.build, outDir: resolve('out-test/beatdrop/renderer') }
  }
};
