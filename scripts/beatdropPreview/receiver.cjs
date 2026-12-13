const { spawn } = require('node:child_process');
const path = require('node:path');
const executable = process.env.MM_BEATDROP_BUNDLE
  ? path.join(process.env.MM_BEATDROP_BUNDLE, 'receiver.exe')
  : path.resolve(__dirname, '../../dist-msix-test/diagnostics/spout-sdk/receiver.exe');
const MAX_BYTES = 1280 * 720 * 4;
function createReceiver(sender, pid = 0, onFailure = () => {}) {
  const child = spawn(executable, [sender, String(pid)], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });
  let pending,
    header = Buffer.alloc(0),
    chunks = [],
    size = 0,
    dimensions,
    closed = false,
    detail = '',
    stopping,
    failure;
  const fail = (error) => {
    if (!closed && !failure) {
      failure = error;
      onFailure(error);
    }
    if (pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
      pending = null;
    }
  };
  child.on('error', fail);
  child.stdin.on('error', fail);
  child.on('exit', (code) => fail(new Error(`Spout receiver exited (${code}). ${detail}`)));
  child.stderr.on('data', (value) => {
    detail = (detail + value.toString()).slice(-2000);
  });
  child.stdout.on('data', (data) => {
    try {
      while (data.length) {
        if (!dimensions) {
          const take = Math.min(20 - header.length, data.length);
          header = Buffer.concat([header, data.subarray(0, take)]);
          data = data.subarray(take);
          if (header.length < 20) continue;
          const magic = header.readUInt32LE(0),
            width = header.readUInt32LE(4),
            height = header.readUInt32LE(8),
            bytes = header.readUInt32LE(12),
            sourceFrame = header.readUInt32LE(16);
          header = Buffer.alloc(0);
          if (magic !== 0x46564d4d || bytes > MAX_BYTES || bytes !== width * height * 4)
            throw new Error('Invalid native image packet');
          dimensions = { width, height, bytes, sourceFrame };
        }
        const take = Math.min(dimensions.bytes - size, data.length);
        if (take) {
          chunks.push(data.subarray(0, take));
          size += take;
          data = data.subarray(take);
        }
        if (size === dimensions.bytes) {
          const frame = {
            sourceFrame: dimensions.sourceFrame,
            width: dimensions.width,
            height: dimensions.height,
            pixels: Buffer.concat(chunks, size)
          };
          dimensions = null;
          chunks = [];
          size = 0;
          if (pending) {
            const current = pending;
            pending = null;
            clearTimeout(current.timer);
            current.resolve(frame);
          }
        }
      }
    } catch (error) {
      fail(error);
      child.kill();
    }
  });
  return {
    child,
    request() {
      if (closed || failure || pending)
        return Promise.reject(
          failure || new Error('Receiver is closed or already reading a frame')
        );
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          fail(new Error('Spout frame read timed out'));
          child.kill();
        }, 5000);
        pending = { resolve, reject, timer };
        child.stdin.write('F\n', (error) => {
          if (error) fail(error);
        });
      });
    },
    command(value) {
      if (!closed && !failure && ['H', 'S', 'C', 'N', 'P', 'O'].includes(value))
        child.stdin.write(value + '\n');
    },
    close() {
      if (stopping) return stopping;
      closed = true;
      fail(new Error('Receiver closed'));
      stopping = new Promise((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) {
          resolve();
          return;
        }
        const timer = setTimeout(() => child.kill(), 1500);
        child.once('close', () => {
          clearTimeout(timer);
          resolve();
        });
        child.stdin.end('Q\n');
      });
      return stopping;
    }
  };
}
module.exports = { createReceiver, executable };
