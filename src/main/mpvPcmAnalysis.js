import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { mpvCompatibilityScript } from './mpvCompatibility.js';

const rate = 44100,
  bytesPerSecond = rate * 2,
  maxBytes = bytesPerSecond * 3;
const pending = { level: 0, peak: 0, available: false, analysisPending: true };
const unavailable = {
  level: 0,
  peak: 0,
  available: false,
  analysisPending: false,
  analysisError:
    'Audio analysis could not be prepared for this track. Try reopening the visualizer.'
};

// A bounded, read-only analysis decoder. It never controls the audible player,
// opens a sound device, records system audio or writes decoded audio to disk.
export class MpvPcmAnalysis {
  constructor({
    executable,
    getPlayback,
    onFrame,
    spawnProcess = spawn,
    platform = process.platform,
    clock = () => Date.now()
  }) {
    Object.assign(this, { executable, getPlayback, onFrame, spawnProcess, platform, clock });
    this.enabled = false;
    this.retiring = new Set();
    this.job = null;
  }
  setEnabled(enabled) {
    if (this.enabled === enabled) return;
    this.enabled = enabled;
    clearTimeout(this.timer);
    if (!enabled) this.failedKey = null;
    if (enabled) this.tick();
    else if (this.job) void this.cancel(this.job);
  }
  async cancel(job) {
    if (job.stopping) return job.stopping;
    job.cancelled = true;
    if (this.job === job) this.job = null;
    job.child?.kill();
    job.stopping = (async () => {
      await job.ready?.catch(() => {});
      for (const socket of job.sockets) socket.destroy();
      if (job.child && job.child.exitCode === null && job.child.signalCode === null)
        job.child.kill();
      if (job.closed) await job.closed;
      if (job.server) await new Promise((resolve) => job.server.close(() => resolve()));
      if (job.root) {
        if (
          path.dirname(job.root) !== path.resolve(tmpdir()) ||
          !path.basename(job.root).startsWith('music-molecule-analysis-')
        )
          throw new Error('Unexpected analysis temporary directory.');
        await rm(job.root, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
      }
      job.data = Buffer.alloc(0);
    })().catch((error) => console.warn('Visualizer analysis cleanup:', error.message));
    this.retiring.add(job.stopping);
    try {
      await job.stopping;
    } finally {
      this.retiring.delete(job.stopping);
    }
  }
  start(playback) {
    const job = {
      key: playback.key,
      file: playback.file,
      start: Math.max(0, playback.position - 0.1),
      created: this.clock(),
      data: Buffer.alloc(0),
      offset: 0,
      total: 0,
      sockets: new Set(),
      last: { position: playback.position, time: this.clock() }
    };
    const previous = [...this.retiring];
    this.job = job;
    this.failedKey = null;
    job.ready = this.open(job, previous).catch(() => {
      if (!job.cancelled) job.failed = true;
    });
    this.onFrame({ ...pending });
    return job;
  }
  async open(job, previous) {
    await Promise.all(previous);
    if (job.cancelled) return;
    job.root = await mkdtemp(path.join(tmpdir(), 'music-molecule-analysis-'));
    const script = path.join(job.root, 'compatibility.lua');
    await writeFile(script, mpvCompatibilityScript, 'utf8');
    if (job.cancelled) return;
    let output = '/dev/stdout';
    if (this.platform === 'win32') {
      output = `\\\\.\\pipe\\music-molecule-analysis-${process.pid}-${randomUUID()}`;
      job.server = createServer((socket) => this.attach(job, socket));
      job.server.on('error', () => {
        if (!job.cancelled) job.failed = true;
      });
      await new Promise((resolve, reject) => {
        job.server.once('error', reject);
        job.server.listen(output, resolve);
      });
      if (job.cancelled) return;
    }
    const child = this.spawnProcess(
      this.executable,
      [
        '--no-config',
        '--no-terminal',
        '--no-video',
        '--audio-display=no',
        '--osc=no',
        '--input-default-bindings=no',
        '--load-scripts=no',
        `--script=${script}`,
        '--ytdl=no',
        '--autoload-files=no',
        '--resume-playback=no',
        '--keep-open=no',
        '--cache=no',
        '--prefetch-playlist=no',
        '--demuxer-readahead-secs=0',
        '--ao=pcm',
        '--ao-pcm-waveheader=no',
        `--ao-pcm-file=${output}`,
        '--audio-format=s16',
        '--audio-samplerate=44100',
        '--audio-channels=mono',
        '--volume=100',
        '--hr-seek=yes',
        `--start=${job.start}`,
        '--',
        job.file
      ],
      {
        windowsHide: true,
        shell: false,
        stdio: ['ignore', this.platform === 'win32' ? 'ignore' : 'pipe', 'pipe']
      }
    );
    job.child = child;
    child.stderr?.on('data', () => {});
    child.on('error', () => {
      if (!job.cancelled) job.failed = true;
    });
    job.closed = new Promise((resolve) =>
      child.once('close', (code) => {
        job.eof = true;
        if (code !== 0 && !job.cancelled) job.failed = true;
        resolve();
      })
    );
    if (child.stdout) this.attach(job, child.stdout);
    if (job.cancelled) child.kill();
  }
  attach(job, socket) {
    if (job.cancelled || job.sockets.size) {
      socket.destroy();
      return;
    }
    job.sockets.add(socket);
    job.reader = socket;
    socket.on('error', () => {
      if (!job.cancelled) job.failed = true;
    });
    socket.on('end', () => {
      job.eof = true;
    });
    socket.on('data', (chunk) => {
      if (job.cancelled) return;
      job.total += chunk.length;
      job.data = Buffer.concat([job.data, chunk]);
      if (job.data.length > maxBytes) {
        const excess = job.data.length - maxBytes;
        job.data = job.data.subarray(excess);
        job.offset += excess;
      }
      this.throttle(job);
    });
  }
  throttle(job) {
    const playback = this.getPlayback();
    if (
      !playback ||
      playback.key !== job.key ||
      job.start + job.total / bytesPerSecond > playback.position + 0.6
    )
      job.reader?.pause();
    else job.reader?.resume();
  }
  tick() {
    if (!this.enabled) return;
    try {
      const playback = this.getPlayback();
      if (!playback || !playback.ready || playback.ended) {
        if (this.job) void this.cancel(this.job);
        this.onFrame({ level: 0, peak: 0, available: true });
        return;
      }
      if (this.failedKey === playback.key) {
        this.onFrame({ ...unavailable });
        return;
      }
      let job = this.job;
      if (job && job.key !== playback.key) {
        void this.cancel(job);
        job = null;
      }
      if (playback.seeking) {
        if (job) void this.cancel(job);
        this.onFrame({ ...pending });
        return;
      }
      if (playback.paused) {
        if (job) void this.cancel(job);
        this.onFrame({ level: 0, peak: 0, available: true });
        return;
      }
      if (job) {
        const time = this.clock(),
          delta = playback.position - job.last.position,
          wall = (time - job.last.time) / 1000;
        const end = Math.floor((playback.position - job.start) * rate) * 2;
        if (
          Math.abs(delta - wall) > Math.max(0.35, wall + 0.25) ||
          (job.data.length && end - 2048 < job.offset)
        ) {
          void this.cancel(job);
          job = null;
        } else job.last = { position: playback.position, time };
      }
      if (!job) job = this.start(playback);
      if (job.failed) {
        this.failedKey = job.key;
        void this.cancel(job);
        this.onFrame({ ...unavailable });
        return;
      }
      if (!job.total && this.clock() - job.created > 15000) {
        job.failed = true;
        this.failedKey = job.key;
        void this.cancel(job);
        this.onFrame({ ...unavailable });
        return;
      }
      this.throttle(job);
      const end = Math.floor((playback.position - job.start) * rate) * 2;
      const offset = end - 2048 - job.offset;
      if (offset < 0 || offset + 2048 > job.data.length) {
        this.onFrame({ ...pending });
        return;
      }
      const waveform = new Array(1024);
      let squares = 0,
        peak = 0;
      for (let index = 0; index < 1024; index++) {
        const value = job.data.readInt16LE(offset + index * 2) / 32768;
        squares += value * value;
        peak = Math.max(peak, Math.abs(value));
        waveform[index] = Math.max(0, Math.min(255, Math.round(128 + value * 127)));
      }
      this.onFrame({
        waveform,
        level: Math.sqrt(squares / 1024),
        peak,
        available: true,
        analysisPending: false
      });
    } catch {
      if (this.job) {
        this.failedKey = this.job.key;
        void this.cancel(this.job);
      }
      this.onFrame({ ...unavailable });
    } finally {
      if (this.enabled) this.timer = setTimeout(() => this.tick(), 80);
    }
  }
  async close() {
    this.setEnabled(false);
    await Promise.all([...this.retiring]);
  }
}
