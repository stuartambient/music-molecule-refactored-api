// Silent, offscreen timing probe. Does not start BeatDrop or connect MM metadata.
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
if (!process.versions.electron) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawnSync(require('electron'), [__filename, ...process.argv.slice(2)], {
    env,
    stdio: 'inherit',
    windowsHide: true
  });
  process.exitCode = child.status ?? 1;
} else {
  const { app, BrowserWindow, ipcMain } = require('electron');
  const { performance } = require('node:perf_hooks');
  const { createReceiver, executable } = require('./receiver.cjs');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'music-spout-benchmark-'));
  app.setPath('userData', profile);
  app.on('window-all-closed', () => {});
  const mode = process.argv.includes('--vsync')
    ? 'vsync'
    : process.argv.includes('--unpaced')
      ? 'unpaced'
      : 'paced';
  let sender,
    receiver,
    win,
    timer,
    deadline,
    requestStart,
    sentAt,
    start,
    previous,
    unique = 0,
    painted = 0,
    inFlight = false,
    stopping = false,
    pendingPaint = 0,
    maxPendingPaint = 0,
    replacedFrames = 0;
  const reads = [],
    acks = [],
    draws = [],
    intervals = [],
    totalFrames = process.argv.includes('--long') ? 900 : 180;
  const summary = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    return {
      mean: values.reduce((a, b) => a + b, 0) / values.length,
      p95: sorted[Math.floor(sorted.length * 0.95)]
    };
  };
  async function finish(error) {
    if (stopping) return;
    stopping = true;
    clearTimeout(timer);
    clearTimeout(deadline);
    await receiver?.close();
    sender?.stdin.end('Q\n');
    if (sender && sender.exitCode === null)
      await new Promise((resolve) => sender.once('close', resolve));
    if (error) {
      console.error(error);
      win?.destroy();
      app.exit(1);
      return;
    }
    const rendererStats = await win.webContents
      .executeJavaScript('window.previewStats')
      .catch(() => ({}));
    assert((rendererStats.maxQueued || 0) <= 2, 'Renderer frame queue grew beyond its bound');
    const result = {
      mode,
      frames: painted,
      rendererMaxQueued: rendererStats.maxQueued,
      maxPendingPaint,
      replacedFrames,
      uniqueFrames: unique,
      fps: 1000 / (intervals.reduce((sum, value) => sum + value, 0) / intervals.length),
      sourceReadMs: summary(reads),
      rendererAckMs: summary(acks),
      drawMs: summary(draws),
      intervalMs: summary(intervals)
    };
    fs.writeFileSync(
      path.resolve(
        __dirname,
        `../../dist-msix-test/diagnostics/spout-benchmark-${mode}${process.argv.includes('--high-rate') ? '-720p' : ''}${process.argv.includes('--copy-frames') ? '-copy' : ''}${process.argv.includes('--pipeline') ? '-pipeline' : ''}${process.argv.includes('--attach-beatdrop') ? '-native' : ''}.json`
      ),
      JSON.stringify(result, null, 2)
    );
    console.log(JSON.stringify(result, null, 2));
    win?.destroy();
    app.exit(0);
  }
  async function next() {
    if (stopping || inFlight || pendingPaint >= (process.argv.includes('--pipeline') ? 2 : 1))
      return;
    inFlight = true;
    requestStart = performance.now();
    try {
      const frame = await receiver.request();
      reads.push(performance.now() - requestStart);
      if (!frame.width) {
        inFlight = false;
        timer = setTimeout(next, 50);
        return;
      }
      if (!start) start = performance.now();
      const key = frame.pixels[0] + frame.pixels[1] * 256;
      if (key !== previous) {
        unique++;
        previous = key;
      }
      sentAt = performance.now();
      pendingPaint++;
      maxPendingPaint = Math.max(maxPendingPaint, pendingPaint);
      assert(pendingPaint <= 2);
      win.webContents.send('preview-frame', frame);
    } catch (error) {
      void finish(error);
    } finally {
      inFlight = false;
      if (process.argv.includes('--pipeline') && !stopping && pendingPaint < 2) void next();
    }
  }
  ipcMain.on('preview-ready', () => void next());
  ipcMain.on('preview-painted', (_event, stats) => {
    if (stopping) return;
    replacedFrames += stats?.count === 2 ? 1 : 0;
    pendingPaint = Math.max(0, pendingPaint - (stats?.count === 2 ? 2 : 1));
    acks.push(performance.now() - sentAt);
    draws.push(stats.drawMs);
    if (painted) intervals.push(performance.now() - previousAck);
    previousAck = performance.now();
    painted++;
    if (painted >= totalFrames) {
      void finish();
      return;
    }
    if (mode === 'vsync') void next();
    else
      timer = setTimeout(
        next,
        mode === 'unpaced' ? 0 : Math.max(0, 33 - (performance.now() - requestStart))
      );
  });
  let previousAck;
  app.whenReady().then(async () => {
    try {
      if (!process.argv.includes('--attach-beatdrop'))
        sender = spawn(
          process.argv.includes('--high-rate')
            ? path.resolve(
                __dirname,
                '../../dist-msix-test/diagnostics/spout-sdk/receiver-perf.exe'
              )
            : executable,
          process.argv.includes('--high-rate')
            ? ['--test-sender', '1280', '720', '60']
            : ['--test-sender'],
          {
            windowsHide: true,
            stdio: ['pipe', 'ignore', 'pipe']
          }
        );
      receiver = createReceiver(
        process.argv.includes('--attach-beatdrop') ? 'BeatDrop' : 'MMSpoutTest'
      );
      win = new BrowserWindow({
        width: 960,
        height: 640,
        show: false,
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          offscreen: true,
          additionalArguments: [
            ...(mode === 'vsync' ? [] : ['--preview-immediate-draw']),
            ...(process.argv.includes('--copy-frames') ? ['--preview-copy-frames'] : [])
          ],
          backgroundThrottling: false
        }
      });
      deadline = setTimeout(() => void finish(new Error('Benchmark timed out')), 60000);
      await win.loadFile(path.join(__dirname, 'preview.html'));
    } catch (error) {
      void finish(error);
    }
  });
}
