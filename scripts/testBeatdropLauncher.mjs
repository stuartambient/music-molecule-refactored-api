import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { createRequire } from 'node:module';
const { createBeatdropPreviewLauncher, visualizerMenu } = createRequire(import.meta.url)(
  '../src/main/beatdropPreviewLauncher.cjs'
);
function fixture(extra = {}) {
  const children = [];
  const launcher = createBeatdropPreviewLauncher({
    enabled: true,
    entry: 'C:/fixture/scripts/beatdropPreview/main.cjs',
    exists: () => true,
    executable: 'electron.exe',
    startupMs: 100,
    shutdownMs: 20,
    spawnChild(file, args, options) {
      const child = new EventEmitter();
      Object.assign(child, {
        connected: true,
        stdout: new PassThrough(),
        stderr: new PassThrough(),
        sent: [],
        send(message, callback) {
          child.sent.push(message.type);
          callback?.();
        },
        kill() {
          child.emit('close', null);
        }
      });
      children.push({ child, file, args, options });
      return child;
    },
    ...extra
  });
  return { launcher, children };
}
test('menu includes Butterchurn and routes BeatDrop separately; uninstalled BeatDrop stays disabled', async () => {
  let styles = 0,
    beats = 0;
  const menu = visualizerMenu({
    visualizer: { open: async () => styles++ },
    beatdrop: { open: async () => beats++ },
    beatdropEnabled: true,
    showError: assert.fail
  });
  assert.equal(menu.submenu[0].label, 'Butterchurn…');
  menu.submenu[0].click();
  menu.submenu[1].click();
  await Promise.resolve();
  assert.equal(styles, 1);
  assert.equal(beats, 1);
  assert.equal(visualizerMenu({ beatdropEnabled: false }).submenu[1].enabled, false);
});
test('concurrent opens share startup and later opens focus the owned preview; close waits for it', async () => {
  const { launcher, children } = fixture();
  const first = launcher.open(),
    second = launcher.open();
  assert.equal(children.length, 1);
  const { child, options, args } = children[0];
  assert(args.includes('--managed-preview'));
  assert.equal(options.env.ELECTRON_RUN_AS_NODE, undefined);
  assert(options.stdio.includes('ipc'));
  assert.equal(options.windowsHide, false, 'The Electron UI must not inherit SW_HIDE');
  child.emit('message', { type: 'beatdrop-preview-ready' });
  await Promise.all([first, second]);
  await launcher.open();
  assert(child.sent.includes('beatdrop-preview-focus'));
  let closed = false;
  const stopping = launcher.close().then(() => {
    closed = true;
  });
  await Promise.resolve();
  assert.equal(closed, false);
  assert(child.sent.includes('beatdrop-preview-quit'));
  child.emit('close', 0);
  await stopping;
  await assert.rejects(launcher.open(), /closing/);
});
test('user close allows reopening; failed startup reports its diagnostic and can be retried', async () => {
  const { launcher, children } = fixture();
  const first = launcher.open();
  children[0].child.stderr.write('Missing native helper');
  children[0].child.emit('close', 1);
  await assert.rejects(first, /Missing native helper/);
  const again = launcher.open();
  children[1].child.emit('message', { type: 'beatdrop-preview-ready' });
  await again;
  children[1].child.emit('close', 0);
  const third = launcher.open();
  children[2].child.emit('message', { type: 'beatdrop-preview-ready' });
  await third;
  children[2].child.emit('close', 0);
  await launcher.close();
});
test('startup timeout requests clean shutdown and forces only its own child if necessary', async () => {
  const { launcher, children } = fixture({ startupMs: 5, shutdownMs: 5 });
  await assert.rejects(launcher.open(), /taking too long/);
  assert(children[0].child.sent.includes('beatdrop-preview-quit'));
  await launcher.close();
});
test('unsupported build and missing preview fail before spawning', async () => {
  for (const extra of [{ enabled: false }, { exists: () => false }]) {
    const { launcher, children } = fixture(extra);
    await assert.rejects(launcher.open());
    assert.equal(children.length, 0);
    await launcher.close();
  }
});

test('owner shutdown completes on process exit even if Electron omits the close event', async () => {
  const { launcher, children } = fixture();
  const opening = launcher.open();
  const child = children[0].child;
  child.emit('message', { type: 'beatdrop-preview-ready' });
  await opening;
  const stopping = launcher.close();
  child.emit('exit', 0);
  await stopping;
  assert(child.stdout.destroyed);
  assert(child.stderr.destroyed);
});

test('packaged mode uses the auxiliary startup flag, bundled resources and profile-specific metadata', async () => {
  const { launcher, children } = fixture({
    packaged: true,
    bundle: 'C:/app/resources/beatdrop',
    dataDirectory: 'C:/test-data/beatdrop',
    metadataAddress: 'test-pipe'
  });
  const opening = launcher.open();
  const { child, args, options } = children[0];
  assert.deepEqual(args, ['--beatdrop-preview', '--managed-preview']);
  assert.equal(options.env.MM_BEATDROP_BUNDLE, 'C:/app/resources/beatdrop');
  assert.equal(options.env.MM_BEATDROP_DATA, 'C:/test-data/beatdrop');
  assert.equal(options.env.MM_BEATDROP_METADATA_ADDRESS, 'test-pipe');
  child.emit('message', { type: 'beatdrop-preview-ready' });
  await opening;
  child.emit('exit', 0);
  await launcher.close();
});

test('mode handoff passes presentation into the preview and receives its validated current state', async () => {
  const { launcher, children } = fixture();
  const presentation = {
    bounds: { x: -800, y: 40, width: 800, height: 500 },
    fullscreen: true,
    maximized: false
  };
  const opening = launcher.open(presentation);
  const { child, options } = children[0];
  assert.deepEqual(JSON.parse(options.env.MM_BEATDROP_PRESENTATION), presentation);
  child.emit('message', { type: 'beatdrop-preview-ready' });
  await opening;
  const capturing = launcher.capture(false);
  await Promise.resolve();
  child.emit('message', { type: 'beatdrop-preview-presentation', id: 1, value: { presentation } });
  assert.deepEqual((await capturing).presentation, presentation);
  child.emit('message', {
    type: 'beatdrop-preview-presentation',
    value: { presentation: { bounds: { x: 0, y: 0, width: 1, height: 1 } } }
  });
  child.emit('exit', 0);
  assert.deepEqual((await launcher.capture()).presentation, presentation);
  await launcher.close();
});

test('a first-frame startup failure is reported immediately rather than waiting for a generic timeout', async () => {
  const { launcher, children } = fixture();
  const opening = launcher.open();
  children[0].child.emit('message', {
    type: 'beatdrop-preview-failed',
    message: 'Shared image receiver failed'
  });
  await assert.rejects(opening, /Shared image receiver failed/);
  children[0].child.emit('exit', 1);
  await launcher.close();
});
