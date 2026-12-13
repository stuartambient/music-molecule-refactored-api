import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import console from 'node:console';
import { Buffer } from 'node:buffer';
import { setTimeout as wait } from 'node:timers/promises';
import { spawnSync } from 'node:child_process';
import { MpvClient } from '../src/main/mpvClient.js';
import { MpvService } from '../src/main/mpvService.js';
import { MpvPcmAnalysis } from '../src/main/mpvPcmAnalysis.js';
const root = await mkdtemp(path.join(tmpdir(), 'music-mpv-visualizer-'));
const executable = path.resolve('vendor/mpv/windows-x64/mpv.exe');
let elapsed = 0;
const recoveries = [];
const service = new MpvService({
  client: new MpvClient({ executable, extraArgs: ['--ao=null'] }),
  now: () => Date.now() + elapsed
});
service.on('resume-recovery', (event) => recoveries.push(event));
const frames = [],
  children = [];
const analyzer = new MpvPcmAnalysis({
  executable,
  getPlayback: () => {
    const state = service.state;
    if (!service.session || !state || service.halted) return null;
    const track =
      service.entries.get(service.currentId)?.track ||
      service.session.queue?.find((track) => track.track_id === state.trackId);
    return track
      ? {
          key: state.entryKey || state.trackId,
          file: track.audiotrack,
          position: state.position,
          paused: state.paused,
          seeking: state.seeking,
          ready: state.ready && !service.loading,
          ended: state.ended
        }
      : null;
  },
  onFrame: (frame) => {
    frames.push({ ...frame, track: service.state?.trackId, position: service.state?.position });
    if (analyzer.job?.child && !children.includes(analyzer.job.child))
      children.push(analyzer.job.child);
  }
});
const frequency = (waveform) => {
  let rising = 0;
  for (let i = 1; i < waveform.length; i++)
    if (waveform[i - 1] < 128 && waveform[i] >= 128) rising++;
  return (rising * 44100) / 1024;
};
async function until(check, message) {
  const deadline = Date.now() + 9000;
  while (Date.now() < deadline) {
    if (check()) return;
    await wait(40);
  }
  throw new Error(message);
}
function wave(seconds, sampleRate, tone) {
  const count = seconds * sampleRate,
    data = Buffer.alloc(44 + count * 2);
  data.write('RIFF');
  data.writeUInt32LE(data.length - 8, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(sampleRate, 24);
  data.writeUInt32LE(sampleRate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++)
    data.writeInt16LE(
      Math.round(Math.sin((i * 2 * Math.PI * tone(i / sampleRate)) / sampleRate) * 15000),
      44 + i * 2
    );
  return data;
}
try {
  const fileA = path.join(root, 'A.wav'),
    fileB = path.join(root, 'B.wav');
  await writeFile(
    fileA,
    wave(8, 44100, (time) => (time < 4 ? 330 : 2200))
  );
  await writeFile(
    fileB,
    wave(4, 96000, () => 880)
  );
  const queue = [
    { track_id: 'A', audiotrack: fileA },
    { track_id: 'B', audiotrack: fileB }
  ];
  assert(
    (
      await service.load(
        {
          sessionId: 'visualizer',
          index: 0,
          source: 'playlistActive',
          gapless: true,
          startTime: 0,
          volume: 0.4
        },
        queue
      )
    ).ok
  );
  analyzer.setEnabled(true);
  await wait(100);
  assert.equal(analyzer.job, null, 'Paused player unnecessarily started an analysis decoder');
  await service.control('visualizer', 'pause', false);
  await until(
    () =>
      frames.some(
        (frame) =>
          frame.track === 'A' && frame.waveform && Math.abs(frequency(frame.waveform) - 330) < 70
      ),
    'No real 330 Hz waveform'
  );
  const firstPid = service.client.child.pid,
    firstDecoder = analyzer.job.child;
  await wait(900);
  assert(analyzer.job.data.length <= 264600);
  assert.deepEqual(
    await readdir(analyzer.job.root),
    ['compatibility.lua'],
    'Decoded audio was written to disk'
  );
  await service.control('visualizer', 'pause', true);
  await wait(150);
  assert.equal(frames.at(-1).waveform, undefined);
  assert.equal(service.state.paused, true);
  await until(
    () => !analyzer.job && analyzer.retiring.size === 0,
    'Paused analysis helper did not exit'
  );
  assert(firstDecoder.exitCode !== null || firstDecoder.signalCode !== null);
  // Simulate elapsed pause time without claiming to reproduce a hardware idle timeout.
  elapsed += 30 * 60000;
  const heldPosition = service.state.position;
  await service.control('visualizer', 'pause', false);
  await until(() => service.state.position > heldPosition + 0.1, 'Native mpv did not resume');
  await wait(1800);
  assert.equal(recoveries.length, 0, 'Healthy native resume unnecessarily reset output');
  await service.control('visualizer', 'pause', true);
  await service.control('visualizer', 'seek', 5);
  await service.control('visualizer', 'pause', false);
  const start = frames.length;
  await until(
    () =>
      frames
        .slice(start)
        .some(
          (frame) =>
            frame.track === 'A' &&
            frame.waveform &&
            Math.abs(frequency(frame.waveform) - 2200) < 100
        ),
    'Seek did not resynchronize the actual waveform'
  );
  assert.notEqual(analyzer.job.child, firstDecoder);
  assert(
    firstDecoder.exitCode !== null || firstDecoder.signalCode !== null,
    'Old decoder survived seek'
  );
  await service.control('visualizer', 'volume', 0.3);
  await service.control('visualizer', 'seek', 7.6);
  await until(
    () =>
      frames.some(
        (frame) =>
          frame.track === 'B' && frame.waveform && Math.abs(frequency(frame.waveform) - 880) < 70
      ),
    'Automatic next track did not replace the waveform'
  );
  const position = service.state.position;
  await analyzer.close();
  await wait(150);
  assert(service.state.position > position);
  assert.equal(service.state.paused, false);
  assert.equal(service.client.child.pid, firstPid);
  assert.equal(await service.client.command(['get_property', 'current-ao']), 'null');
  assert(Math.abs(service.state.volume - 0.3) < 0.001);
  console.log(
    'PASS mpv analysis follows actual frequency, pause/resume, seek, high-rate audio and automatic next track; closing it preserves the primary player/output/volume'
  );
  for (const format of ['flac', 'mp3', 'ogg', 'opus', 'm4a']) {
    const file = path.join(root, 'sample.' + format);
    const encoded = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', fileB, file], {
      windowsHide: true
    });
    if (encoded.error || encoded.status !== 0)
      throw new Error(encoded.error?.message || encoded.stderr.toString());
    const sessionId = 'format-' + format;
    assert(
      (
        await service.load(
          {
            sessionId,
            index: 0,
            source: 'playlistActive',
            gapless: false,
            startTime: 0,
            volume: 0.3
          },
          [{ track_id: format, audiotrack: file }]
        )
      ).ok
    );
    await service.control(sessionId, 'pause', false);
    const from = frames.length;
    analyzer.setEnabled(true);
    await until(
      () =>
        frames
          .slice(from)
          .some(
            (frame) =>
              frame.track === format &&
              frame.waveform &&
              Math.abs(frequency(frame.waveform) - 880) < 100
          ),
      'No actual waveform for ' + format
    );
    await analyzer.close();
  }
  console.log('PASS generated FLAC, MP3, Ogg, Opus and M4A produce real mpv analysis waveforms');
  const finalStart = frames.length;
  analyzer.setEnabled(true);
  await until(
    () => frames.slice(finalStart).some((frame) => frame.waveform),
    'No waveform before stop test'
  );
  await service.stop('format-m4a');
  await until(
    () => !analyzer.job && analyzer.retiring.size === 0,
    'Stopping playback left its analysis process alive'
  );
  assert.equal(service.session, null);
  console.log('PASS stopping playback releases the analysis process and its file handle');
} finally {
  await analyzer.close();
  await service.close();
  assert(
    children.every((child) => child.exitCode !== null || child.signalCode !== null),
    'Analysis child was orphaned'
  );
  assert.equal(path.dirname(root), path.resolve(tmpdir()));
  assert(path.basename(root).startsWith('music-mpv-visualizer-'));
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
