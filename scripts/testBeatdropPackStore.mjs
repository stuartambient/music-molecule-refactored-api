import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
const { createBeatdropPackStore } = createRequire(import.meta.url)(
  '../src/main/beatdropPackStore.cjs'
);
const digest = (value) => createHash('sha256').update(value).digest('hex');
const metadata = { id: 'beatdrop', format: 1, version: '1.5', platform: 'win32-x64' };
const script = path.resolve('src/main/assets/installBeatdropPack.ps1');
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-addon-test-'));
  t.after(() => {
    assert.equal(path.dirname(root), os.tmpdir());
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  const archive = path.join(root, 'fixture.mmvisualizer');
  fs.writeFileSync(archive, 'fixture');
  const pack = {
    version: '1.5',
    sha256: digest('fixture'),
    coreFiles: { 'BeatDrop_x64.exe': digest('engine'), 'receiver.exe': digest('receiver') }
  };
  const destination = path.join(root, 'installed');
  const extract = async (_archive, stage) => {
    fs.mkdirSync(path.join(stage, 'engine'));
    fs.writeFileSync(path.join(stage, 'pack.json'), JSON.stringify(metadata));
    fs.writeFileSync(path.join(stage, 'engine/BeatDrop_x64.exe'), 'engine');
    fs.writeFileSync(path.join(stage, 'engine/receiver.exe'), 'receiver');
  };
  return { root, archive, pack, destination, extract };
}
test('recognized pack installs atomically, survives restart, and checks executable integrity', async (t) => {
  const f = fixture(t),
    options = { root: f.destination, catalog: [f.pack], extract: f.extract };
  const store = createBeatdropPackStore(options);
  assert.equal(store.installed(), null);
  await store.install(f.archive);
  const reopened = createBeatdropPackStore(options),
    bundle = await reopened.runtime();
  assert(bundle.startsWith(f.destination));
  assert.equal(fs.readFileSync(path.join(bundle, 'receiver.exe'), 'utf8'), 'receiver');
  fs.writeFileSync(path.join(bundle, 'receiver.exe'), 'changed');
  await assert.rejects(reopened.runtime(), /changed/);
});
test('unknown archives and corrupted replacements leave the installed pack in place', async (t) => {
  const f = fixture(t),
    store = createBeatdropPackStore({ root: f.destination, catalog: [f.pack], extract: f.extract });
  await store.install(f.archive);
  const pointer = fs.readFileSync(path.join(f.destination, 'current.json'), 'utf8');
  fs.writeFileSync(f.archive, 'unrecognized');
  await assert.rejects(store.install(f.archive), /not a recognized/);
  fs.writeFileSync(f.archive, 'replacement');
  const replacement = { ...f.pack, sha256: digest('replacement') };
  const broken = createBeatdropPackStore({
    root: f.destination,
    catalog: [f.pack, replacement],
    extract: async (_file, stage) => {
      await f.extract(_file, stage);
      fs.writeFileSync(path.join(stage, 'engine/receiver.exe'), 'bad');
    }
  });
  await assert.rejects(broken.install(f.archive), /damaged/);
  assert.equal(fs.readFileSync(path.join(f.destination, 'current.json'), 'utf8'), pointer);
  assert(!fs.readdirSync(f.destination).some((name) => name.startsWith('.install-')));
  assert(await store.runtime());
});
test('cancelled extraction preserves the current installation and cleans staging', async (t) => {
  const f = fixture(t),
    controller = new AbortController();
  const store = createBeatdropPackStore({
    root: f.destination,
    catalog: [f.pack],
    extract: f.extract
  });
  await store.install(f.archive);
  const before = store.installed().bundle;
  fs.writeFileSync(f.archive, 'replacement');
  const replacement = { ...f.pack, sha256: digest('replacement') };
  const cancel = createBeatdropPackStore({
    root: f.destination,
    catalog: [f.pack, replacement],
    extract: async (...args) => {
      await f.extract(...args);
      controller.abort();
    }
  });
  await assert.rejects(cancel.install(f.archive, { signal: controller.signal }));
  assert.equal(store.installed().bundle, before);
  assert(!fs.readdirSync(f.destination).some((name) => name.startsWith('.install-')));
});
test('installation pointer cannot select a folder outside the managed root', async (t) => {
  const f = fixture(t);
  fs.mkdirSync(f.destination);
  fs.writeFileSync(
    path.join(f.destination, 'current.json'),
    JSON.stringify({ sha256: f.pack.sha256, directory: '../../elsewhere' })
  );
  assert.equal(
    createBeatdropPackStore({ root: f.destination, catalog: [f.pack] }).installed(),
    null
  );
});
function zip(file, entries) {
  const env = {
    ...process.env,
    MM_ZIP_TEST_PATH: file,
    MM_ZIP_TEST_ENTRIES: JSON.stringify(entries)
  };
  delete env.PSModulePath;
  const command = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[System.IO.Compression.ZipFile]::Open($env:MM_ZIP_TEST_PATH,[System.IO.Compression.ZipArchiveMode]::Create); try {foreach($item in ($env:MM_ZIP_TEST_ENTRIES|ConvertFrom-Json)){$e=$z.CreateEntry($item.name);$w=[System.IO.StreamWriter]::new($e.Open());try{$w.Write($item.text)}finally{$w.Dispose()}}}finally{$z.Dispose()}`;
  const result = spawnSync(
    path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command],
    { env, windowsHide: true, encoding: 'utf8' }
  );
  assert.equal(result.status, 0, result.stderr);
}
for (const extra of [
  [{ name: '../escaped.txt', text: 'blocked' }],
  [
    { name: 'engine/A.txt', text: 'one' },
    { name: 'engine/a.txt', text: 'two' }
  ]
]) {
  test(
    'native ZIP extraction rejects ' + extra[0].name,
    { skip: process.platform !== 'win32' },
    async (t) => {
      const f = fixture(t);
      fs.unlinkSync(f.archive);
      zip(f.archive, [
        { name: 'pack.json', text: JSON.stringify(metadata) },
        { name: 'engine/BeatDrop_x64.exe', text: 'engine' },
        { name: 'engine/receiver.exe', text: 'receiver' },
        ...extra
      ]);
      f.pack.sha256 = digest(fs.readFileSync(f.archive));
      const store = createBeatdropPackStore({ root: f.destination, catalog: [f.pack], script });
      await assert.rejects(store.install(f.archive), /archive path|Duplicate|unpack/i);
      assert.equal(fs.existsSync(path.join(f.destination, 'escaped.txt')), false);
      assert(!fs.readdirSync(f.destination).some((name) => name.startsWith('.install-')));
    }
  );
}
test(
  'native ZIP extraction installs a complete known pack without a Windows installer',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const f = fixture(t);
    fs.unlinkSync(f.archive);
    zip(f.archive, [
      { name: 'pack.json', text: JSON.stringify(metadata) },
      { name: 'engine/BeatDrop_x64.exe', text: 'engine' },
      { name: 'engine/receiver.exe', text: 'receiver' }
    ]);
    f.pack.sha256 = digest(fs.readFileSync(f.archive));
    const store = createBeatdropPackStore({ root: f.destination, catalog: [f.pack], script });
    await store.install(f.archive);
    assert(await store.runtime());
  }
);
