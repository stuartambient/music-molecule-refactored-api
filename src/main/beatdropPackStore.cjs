const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
async function hashFile(file, signal) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file, { signal })) hash.update(chunk);
  return hash.digest('hex');
}
function extractArchive(archive, destination, script, signal) {
  return new Promise((resolve, reject) => {
    const ownedScript = path.join(destination, '.extract-' + randomUUID() + '.ps1');
    fs.writeFileSync(ownedScript, fs.readFileSync(script), { flag: 'wx' });
    const env = { ...process.env };
    delete env.PSModulePath;
    const child = spawn(
      path.join(
        process.env.SystemRoot || 'C:/Windows',
        'System32/WindowsPowerShell/v1.0/powershell.exe'
      ),
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        ownedScript,
        '-Archive',
        archive,
        '-Destination',
        destination
      ],
      { env, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] }
    );
    let detail = '';
    child.stderr.on('data', (value) => {
      detail = (detail + value).slice(-3000);
    });
    const abort = () => child.kill();
    signal?.addEventListener('abort', abort, { once: true });
    child.once('error', reject);
    child.once('close', (code) => {
      if (fs.existsSync(ownedScript)) fs.unlinkSync(ownedScript);
      signal?.removeEventListener('abort', abort);
      if (signal?.aborted) reject(new Error('Visualizer installation cancelled.'));
      else if (code !== 0) reject(new Error('Could not unpack visualizer: ' + detail));
      else resolve();
    });
    if (signal?.aborted) abort();
  });
}
function createBeatdropPackStore({ root, catalog, script, extract = extractArchive }) {
  function installed() {
    try {
      const state = JSON.parse(fs.readFileSync(path.join(root, 'current.json'), 'utf8'));
      const pack = catalog.find((pack) => pack.sha256 === state.sha256);
      if (
        !pack ||
        !/^[a-f0-9]{16}-[a-f0-9]{8}$/.test(state.directory) ||
        !state.directory.startsWith(pack.sha256.slice(0, 16))
      )
        return null;
      const bundle = path.join(root, state.directory, 'engine');
      if (
        !fs.existsSync(path.join(bundle, 'BeatDrop_x64.exe')) ||
        !fs.existsSync(path.join(bundle, 'receiver.exe'))
      )
        return null;
      return { pack, bundle };
    } catch {
      return null;
    }
  }
  async function runtime() {
    const current = installed();
    if (!current) throw new Error('Install a BeatDrop pack from the Visualizer menu first.');
    for (const [file, expected] of Object.entries(current.pack.coreFiles))
      if ((await hashFile(path.join(current.bundle, file))) !== expected)
        throw new Error('Installed BeatDrop files have changed. Reinstall the pack.');
    return current.bundle;
  }
  async function install(archive, { signal } = {}) {
    signal?.throwIfAborted();
    const digest = await hashFile(archive, signal);
    const pack = catalog.find((pack) => pack.sha256 === digest);
    if (!pack)
      throw new Error(
        'This is not a recognized BeatDrop pack for this version of Music Molecule. Use a matching Music Molecule visualizer pack.'
      );
    if (installed()?.pack.sha256 === digest) {
      try {
        await runtime();
        return pack;
      } catch {
        /* Reinstall a damaged pack. */
      }
    }
    fs.mkdirSync(root, { recursive: true });
    const stage = fs.mkdtempSync(path.join(root, '.install-'));
    const directory = digest.slice(0, 16) + '-' + randomUUID().slice(0, 8),
      final = path.join(root, directory);
    let promoted = false,
      committed = false,
      pointer;
    try {
      await extract(archive, stage, script, signal);
      signal?.throwIfAborted();
      const metadata = JSON.parse(fs.readFileSync(path.join(stage, 'pack.json'), 'utf8'));
      if (
        metadata.id !== 'beatdrop' ||
        metadata.format !== 1 ||
        metadata.version !== pack.version ||
        metadata.platform !== 'win32-x64'
      )
        throw new Error('Invalid BeatDrop pack metadata.');
      for (const [file, expected] of Object.entries(pack.coreFiles)) {
        if ((await hashFile(path.join(stage, 'engine', file), signal)) !== expected)
          throw new Error('BeatDrop pack is incomplete or damaged.');
      }
      signal?.throwIfAborted();
      fs.renameSync(stage, final);
      promoted = true;
      pointer = path.join(root, '.current-' + randomUUID() + '.json');
      fs.writeFileSync(
        pointer,
        JSON.stringify({ sha256: digest, directory, version: pack.version }, null, 2),
        { flag: 'wx' }
      );
      fs.renameSync(pointer, path.join(root, 'current.json'));
      committed = true;
      return pack;
    } finally {
      if (pointer && fs.existsSync(pointer)) fs.unlinkSync(pointer);
      const owned = promoted ? final : stage;
      if (!committed) {
        if (path.dirname(path.resolve(owned)) !== path.resolve(root))
          throw new Error('Refusing to remove outside the visualizer directory.');
        fs.rmSync(owned, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      }
    }
  }
  return { installed, runtime, install };
}
module.exports = { createBeatdropPackStore, hashFile };
