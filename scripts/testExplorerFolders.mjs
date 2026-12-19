import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { prepareExplorerMusic, walkExplorerSelection } from '../src/main/explorerMusic.js';
import {
  launchFiles,
  registerFileActivation,
  createFileActivationInbox,
  restartArguments
} from '../src/main/fileActivation.js';
const require = createRequire(import.meta.url);
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-explorer-folders-'));
  t.after(async () => {
    assert.equal(path.dirname(root), await fs.realpath(os.tmpdir()));
    assert(path.basename(root).startsWith('mm-explorer-folders-'));
    await fs.rm(root, { recursive: true, force: true });
  });
  const write = async (file) => {
    const full = path.join(root, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, 'fixture');
    return full;
  };
  return { root, write };
}
const loaders = (calls) => ({
  expandFolders: true,
  prepareAudio: async (files) => {
    calls.push(...files);
    return { tracks: files.map((file) => ({ audiotrack: file })), skippedCount: 0, examples: [] };
  },
  readPlaylist: async () => {
    throw new Error('Folder discovery must ignore playlist files');
  }
});

test('folders recursively load only audio in natural filename order, ignoring embedded playlists and artwork', async (t) => {
  const { root, write } = await fixture(t);
  await write('Album/Disc 10/02 second.mp3');
  await write('Album/Disc 2/10 tenth.FLAC');
  await write('Album/Disc 2/02 second.opus');
  await write('Album/cover.jpg');
  await write('Album/album.m3u');
  await write('Album/readme.txt');
  await write('Album/album.cue');
  const calls = [];
  const result = await prepareExplorerMusic([path.join(root, 'Album')], loaders(calls));
  assert.deepEqual(
    calls.map((file) => path.relative(root, file).replaceAll('\\', '/')),
    ['Album/Disc 2/02 second.opus', 'Album/Disc 2/10 tenth.FLAC', 'Album/Disc 10/02 second.mp3']
  );
  assert.equal(result.tracks.length, 3);
  assert.equal(result.skippedCount, 0);
});

test('overlapping folder and audio selections avoid duplicates; explicit M3U loading remains supported', async (t) => {
  const { root, write } = await fixture(t);
  const one = await write('Album/Disc 1/01.wav'),
    two = await write('Album/Disc 2/02.m4a'),
    playlist = await write('Album/set.m3u8');
  const calls = [];
  let read;
  const result = await prepareExplorerMusic(
    [one, path.join(root, 'Album'), path.join(root, 'Album/Disc 1'), playlist],
    {
      ...loaders(calls),
      readPlaylist: async (file) => {
        read = file;
        return {
          tracks: [{ audiotrack: two }, { audiotrack: two }],
          unavailableCount: 0,
          examples: []
        };
      }
    }
  );
  assert.deepEqual(calls, [one, two]);
  assert.equal(read, playlist);
  assert.equal(result.tracks.length, 4);
});

test('unreadable or missing folders are reported while other selected albums still load', async (t) => {
  const { root, write } = await fixture(t);
  const good = await write('Good/one.mp3');
  await write('Locked/one.mp3');
  const original = fs.readdir.bind(fs);
  t.mock.method(fs, 'readdir', async (folder, options) => {
    if (path.basename(folder) === 'Locked')
      throw Object.assign(new Error('Access denied'), { code: 'EACCES' });
    return original(folder, options);
  });
  const calls = [];
  const result = await prepareExplorerMusic(
    [path.join(root, 'Locked'), path.join(root, 'Missing'), path.join(root, 'Good')],
    loaders(calls)
  );
  assert.deepEqual(calls, [good]);
  assert.equal(result.skippedCount, 2);
  assert(result.examples[0].message.includes('Access denied'));
});

test('linked subfolders are skipped rather than looping and folder preparation stays batched', async (t) => {
  const { root, write } = await fixture(t);
  const album = path.join(root, 'Album');
  await write('Album/001.wav');
  await fs.symlink(
    album,
    path.join(album, 'Loop'),
    process.platform === 'win32' ? 'junction' : 'dir'
  );
  const entries = [];
  for await (const entry of walkExplorerSelection([album])) entries.push(entry);
  assert.equal(entries.filter((entry) => entry.file).length, 1);
  assert(entries.some((entry) => entry.message?.includes('Linked')));
  const bulk = path.join(root, 'Bulk');
  for (let i = 0; i < 251; i++) await write(`Bulk/${i}.mp3`);
  const batches = [];
  await prepareExplorerMusic([bulk], {
    ...loaders([]),
    prepareAudio: async (files) => {
      batches.push(files.length);
      return { tracks: [], skippedCount: 0, examples: [] };
    }
  });
  assert.deepEqual(batches, [250, 1]);
});

test('folder arguments including drive roots survive cold/warm handoff and are removed on restart', () => {
  const argv = [
    'mm.exe',
    '--test-profile',
    '--mm-explorer-folders',
    '--mm-explorer-append',
    'C:\\',
    'C:\\Music\\Album.with.dots'
  ];
  assert.deepEqual(launchFiles(argv, 'C:/Music', true, 'win32'), [
    'C:\\',
    'C:\\Music\\Album.with.dots'
  ]);
  const app = new EventEmitter();
  app.isPackaged = true;
  let data;
  app.requestSingleInstanceLock = (value) => {
    data = value;
    return true;
  };
  const inbox = createFileActivationInbox({ schedule: () => 1, cancel() {} }),
    sent = [];
  assert(registerFileActivation(app, inbox, { argv, cwd: 'C:/Music', platform: 'win32' }));
  inbox.connect(
    (request) => sent.push(request),
    () => {}
  );
  assert.equal(data.folders, true);
  assert.equal(inbox.takeRequest(sent[0].id).folders, true);
  app.emit('second-instance', {}, ['mm.exe'], 'C:/Music', data);
  inbox.connect(
    (request) => sent.push(request),
    () => {}
  );
  assert.deepEqual(inbox.takeRequest(sent.at(-1).id), {
    files: ['C:\\', 'C:\\Music\\Album.with.dots'],
    mode: 'append',
    folders: true
  });
  if (process.platform === 'win32')
    assert.deepEqual(restartArguments(argv, 'C:/Music'), ['--test-profile']);
  inbox.close();
  assert(
    require('./msixTestConfig.cjs')
      .manifest('1.0.21.0')
      .includes('<desktop5:ItemType Type="Directory">')
  );
});


test('file and folder shell registrations consistently use the directory-capable namespace', () => {
  const xml = require('./msixTestConfig.cjs').manifest('1.0.22.0');
  assert(!xml.includes('<desktop4:ItemType'));
  assert(xml.includes('<desktop5:ItemType Type=".mp3">'));
  assert(xml.includes('<desktop5:ItemType Type="Directory">'));
});


test('folder and file command identities are independent', () => {
  const xml = require('./msixTestConfig.cjs').manifest('1.0.23.0');
  assert(xml.includes('Id="MusicMoleculeFolderPlay" Clsid="A4EDC5A9-2598-486A-9D71-401B2EA78833"'));
  assert(xml.includes('Id="MusicMoleculePlay" Clsid="A4EDC5A8-2598-486A-9D71-401B2EA78833"'));
});
