import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { hardwareAccelerationEnabled, mainWindowAlwaysOnTopEnabled, displaySettings } from '../src/shared/displayPreferences.js';
import { createApplicationRestart, DEV_RESTART_EXIT_CODE } from '../src/main/applicationRestart.js';
import { createTagSaveQueue } from '../src/main/tagSaveDelivery.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';
import { createRequire } from 'node:module';
const { runDevelopment } = createRequire(import.meta.url)('./runDev.cjs');

test('old/new profiles default on; only explicit false disables and startup state determines restart', () => {
  for (const preferences of [{}, { hardwareAcceleration: true }, { hardwareAcceleration: null }])
    assert.equal(hardwareAccelerationEnabled(preferences), true);
  assert.equal(hardwareAccelerationEnabled({ hardwareAcceleration: false }), false);
  assert.deepEqual(displaySettings({ hardwareAcceleration: false }, true),
    { enabled: false, runningEnabled: true, restartRequired: true, mainWindowAlwaysOnTop: false });
  assert.equal(displaySettings({ hardwareAcceleration: true }, true).restartRequired, false);
  assert.equal(displaySettings({}, false).restartRequired, true);
});

test('display operations are main-only and acceleration preference must be a boolean', () => {
  for (const channel of ['get-display-settings', 'restart-application']) {
    assert.equal(canRequest('main', 'invoke', channel), true);
    assert.equal(canRequest('editor', 'invoke', channel), false);
    assert.equal(canRequest('recovery', 'invoke', channel), false);
    assert.doesNotThrow(() => validateIpcArguments(channel, [], 'main'));
    assert.throws(() => validateIpcArguments(channel, ['extra'], 'main'));
  }
  assert.doesNotThrow(() => validateIpcArguments('save-preferences', [{ hardwareAcceleration: false }], 'main'));
  assert.throws(() => validateIpcArguments('save-preferences', [{ hardwareAcceleration: 'false' }], 'main'));
  assert.throws(() => validateIpcArguments('save-preferences', [{ hardwareAcceleration: false }], 'editor'));
});

test('blocked restart does not quit or arm a future relaunch; successful shutdown relaunches once', () => {
  const app = new EventEmitter();
  let quits = 0, relaunches = 0, blocked = 'Close editors first.';
  app.quit = () => { quits++; };
  app.relaunch = () => { relaunches++; };
  const restart = createApplicationRestart({ app, development: false, getBlockReason: () => blocked });
  assert.equal(restart().message, blocked);
  assert.equal(quits, 0);
  assert.equal(app.listenerCount('will-quit'), 0);
  blocked = '';
  assert.equal(restart().ok, true);
  assert.equal(quits, 1);
  assert.equal(relaunches, 0);
  assert.equal(restart().ok, false);
  app.emit('will-quit');
  app.emit('will-quit');
  assert.equal(relaunches, 1);
});

test('development restart uses a controlled exit only after shutdown', () => {
  const app = new EventEmitter();
  let code;
  app.quit = () => {};
  app.exit = (value) => { code = value; };
  createApplicationRestart({ app, development: true, getBlockReason: () => '' })();
  assert.equal(code, undefined);
  app.emit('will-quit');
  assert.equal(code, DEV_RESTART_EXIT_CODE);
});

test('dev launcher restarts for the requested code, ends on ordinary quit, and stops on signals', () => {
  const children = [], exits = [];
  const session = runDevelopment({
    launch: (_exe, args, options) => {
      assert.ok(args.includes('--watch'));
      assert.equal(options.windowsHide, true);
      const child = Object.assign(new EventEmitter(), { kill: () => {} });
      children.push(child);
      return child;
    }, onExit: (code) => exits.push(code)
  });
  children[0].emit('exit', DEV_RESTART_EXIT_CODE);
  assert.equal(children.length, 2);
  assert.deepEqual(exits, []);
  children[1].emit('exit', 0);
  assert.deepEqual(exits, [0]);
  session.stop('SIGINT');
});

test('tag queue remains busy until all queued workers exit, including post-result work', async () => {
  const workers = [];
  const queue = createTagSaveQueue({ createWorker: () => {
    const worker = Object.assign(new EventEmitter(), { postMessage() {} });
    workers.push(worker);
    return worker;
  } });
  assert.equal(queue.isBusy(), false);
  const first = queue({});
  const second = queue({});
  assert.equal(queue.isBusy(), true);
  await new Promise((resolve) => setImmediate(resolve));
  workers[0].emit('message', { status: 'success' });
  assert.equal(queue.isBusy(), true);
  workers[0].emit('exit', 0);
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(queue.isBusy(), true);
  workers[1].emit('message', { status: 'success' });
  workers[1].emit('exit', 0);
  await second;
  assert.equal(queue.isBusy(), false);
});

test('always-on-top defaults off and only a main-window boolean can be saved', () => {
  for (const preferences of [{}, { mainWindowAlwaysOnTop: false }, { mainWindowAlwaysOnTop: 'true' }])
    assert.equal(mainWindowAlwaysOnTopEnabled(preferences), false);
  assert.equal(displaySettings({ mainWindowAlwaysOnTop: true }, true).mainWindowAlwaysOnTop, true);
  assert.equal(displaySettings({ mainWindowAlwaysOnTop: true }, true).restartRequired, false);
  for (const value of [true, false])
    assert.doesNotThrow(() => validateIpcArguments('save-preferences', [{ mainWindowAlwaysOnTop: value }], 'main'));
  for (const value of ['false', 1, null])
    assert.throws(() => validateIpcArguments('save-preferences', [{ mainWindowAlwaysOnTop: value }], 'main'));
  assert.throws(() => validateIpcArguments('save-preferences', [{ mainWindowAlwaysOnTop: true }], 'editor'));
});
