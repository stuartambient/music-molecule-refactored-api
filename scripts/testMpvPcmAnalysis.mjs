import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { Buffer } from 'node:buffer';
import { setTimeout as wait } from 'node:timers/promises';
import { MpvPcmAnalysis } from '../src/main/mpvPcmAnalysis.js';

test('analysis decoder is file-only, bounded and independent of the playback process', async (t) => {
  const frames = [],
    children = [];
  let playback = { key: 'track', file: 'fixture.wav', position: 0.2, paused: false, ready: true };
  const analyzer = new MpvPcmAnalysis({
    executable: 'fixture-mpv',
    platform: 'linux',
    getPlayback: () => playback,
    onFrame: (frame) => frames.push(frame),
    spawnProcess: (_file, args, options) => {
      assert(args.includes('--ao=pcm'));
      assert(args.includes('--ao-pcm-file=/dev/stdout'));
      assert(args.includes('--audio-samplerate=44100'));
      assert.equal(options.windowsHide, true);
      assert.equal(options.shell, false);
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      child.exitCode = null;
      child.signalCode = null;
      child.kill = () => {
        child.signalCode = 'SIGTERM';
        child.emit('close', null);
        return true;
      };
      children.push(child);
      return child;
    }
  });
  t.after(() => analyzer.close());
  analyzer.setEnabled(true);
  await analyzer.job.ready;
  const job = analyzer.job,
    data = Buffer.alloc(88200 * 2);
  for (let i = 0; i < data.length / 2; i++)
    data.writeInt16LE(Math.round(Math.sin((i * 440 * 2 * Math.PI) / 44100) * 15000), i * 2);
  children[0].stdout.write(data);
  await wait(100);
  assert(children[0].stdout.isPaused(), 'Analysis producer was not backpressured');
  assert(job.data.length <= 264600);
  assert(frames.some((frame) => frame.waveform?.length === 1024 && frame.level > 0.2));
  const primary = { ...playback };
  await analyzer.close();
  assert.deepEqual(playback, primary);
  assert.equal(children[0].signalCode, 'SIGTERM');
  assert.equal(analyzer.retiring.size, 0);
  playback = { ...playback, key: 'next' };
  analyzer.setEnabled(true);
  await analyzer.job.ready;
  await analyzer.close();
  assert.equal(children.length, 2);
  assert.equal(children[1].signalCode, 'SIGTERM');
});
test('closing during analysis startup cannot leave a late decoder process behind', async () => {
  let starts = 0;
  const analyzer = new MpvPcmAnalysis({
    executable: 'fixture',
    getPlayback: () => ({
      key: 'one',
      file: 'fixture.wav',
      position: 0,
      paused: false,
      ready: true
    }),
    onFrame: () => {},
    spawnProcess: () => {
      starts++;
      throw new Error('Must not spawn after close');
    }
  });
  analyzer.setEnabled(true);
  await analyzer.close();
  await wait(20);
  assert.equal(starts, 0);
  assert.equal(analyzer.retiring.size, 0);
});
test('failed analysis stops retrying that track and leaves primary playback untouched', async (t) => {
  const state = { key: 'one', file: 'fixture.wav', position: 1, paused: false, ready: true },
    frames = [];
  let starts = 0;
  const analyzer = new MpvPcmAnalysis({
    executable: 'fixture',
    platform: 'linux',
    getPlayback: () => state,
    onFrame: (frame) => frames.push(frame),
    spawnProcess: () => {
      starts++;
      throw new Error('Unavailable');
    }
  });
  t.after(() => analyzer.close());
  analyzer.setEnabled(true);
  await wait(250);
  assert.equal(starts, 1);
  assert(frames.some((frame) => frame.analysisError));
  assert.equal(state.paused, false);
  assert.equal(state.position, 1);
});
