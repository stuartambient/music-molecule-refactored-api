import assert from 'node:assert/strict';
import { test } from 'node:test';
import process from 'node:process';
import { registerHooks } from 'node:module';
import { fileURLToPath, URL } from 'node:url';
import { buildSync } from 'esbuild';

const toolkit = { dev: false };
globalThis.__rendererLocationToolkit = toolkit;
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '@electron-toolkit/utils')
      return {
        url: 'data:text/javascript,export const is=globalThis.__rendererLocationToolkit',
        shortCircuit: true
      };
    return next(specifier, context);
  }
});
const { rendererEntryUrl, loadWindowRenderer } = await import('../src/main/rendererLocation.js');
const previousUrl = process.env.ELECTRON_RENDERER_URL;

test('renderer loading and authorization share the same entry locations', async (suite) => {
  try {
    for (const entry of ['index', 'splash', 'metadataEditing', 'coverSearchAlt', 'trayPopup']) {
      await suite.test(`packaged ${entry} ignores a leftover development URL`, async () => {
        toolkit.dev = false;
        process.env.ELECTRON_RENDERER_URL = 'http://localhost:5173/';
        const location = rendererEntryUrl(entry);
        const expected = fileURLToPath(new URL(`../src/renderer/${entry}.html`, import.meta.url));
        assert.equal(fileURLToPath(location), expected);
        const loaded = [];
        const result = loadWindowRenderer(
          {
            loadFile: async (file) => {
              loaded.push(file);
              return 'loaded';
            }
          },
          entry
        );
        assert.equal(await result, 'loaded');
        assert.deepEqual(loaded, [expected]);
      });
      await suite.test(`development ${entry} accepts either base URL slash style`, async () => {
        toolkit.dev = true;
        for (const base of ['http://localhost:5173/app', 'http://localhost:5173/app/']) {
          process.env.ELECTRON_RENDERER_URL = base;
          const location = rendererEntryUrl(entry);
          assert.equal(location, `http://localhost:5173/app/${entry}.html`);
          const loaded = [];
          await loadWindowRenderer(
            {
              loadURL: async (url) => {
                loaded.push(url);
              }
            },
            entry
          );
          assert.deepEqual(loaded, [location]);
        }
      });
    }
    await suite.test(
      'development without a server uses packaged HTML and propagates load failures',
      async () => {
        toolkit.dev = true;
        delete process.env.ELECTRON_RENDERER_URL;
        assert.ok(rendererEntryUrl('index').startsWith('file:'));
        const failure = new Error('fixture load failed');
        await assert.rejects(
          loadWindowRenderer(
            {
              loadFile: async () => {
                throw failure;
              }
            },
            'index'
          ),
          (error) => error === failure
        );
      }
    );
    await suite.test('main process bundles in memory without importing its own entrypoint', () => {
      const result = buildSync({
        entryPoints: ['src/main/index.js'],
        bundle: true,
        write: false,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        external: ['*?nodeWorker', '*?asset'],
        metafile: true,
        logLevel: 'silent'
      });
      const entry = 'src/main/index.js';
      const importsToEntry = Object.entries(result.metafile.inputs).flatMap(([source, input]) =>
        input.imports.filter((dependency) => dependency.path === entry).map(() => source)
      );
      assert.deepEqual(
        importsToEntry,
        [],
        'Application startup must not be imported by its dependencies.'
      );
      assert.ok(result.outputFiles[0].text.length > 0);
    });
  } finally {
    toolkit.dev = false;
    if (previousUrl === undefined) delete process.env.ELECTRON_RENDERER_URL;
    else process.env.ELECTRON_RENDERER_URL = previousUrl;
    hooks.deregister();
    delete globalThis.__rendererLocationToolkit;
  }
});
