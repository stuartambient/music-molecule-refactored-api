import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import { test, after } from 'node:test';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { File, ReadStyle, Picture, TagTypes } from 'node-taglib-sharp';
import {
  rebuildTrackTags,
  repairTrackTags,
  readRepairSnapshot,
  readExtendedMpeg,
  restoreTrackBackup
} from '../src/main/rebuildTrackTags.js';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mm-tag-rebuild-test-'));
after(async () => {
  assert.equal(path.dirname(root), os.tmpdir());
  assert(path.basename(root).startsWith('mm-tag-rebuild-test-'));
  await fs.rm(root, { recursive: true, force: true });
});
const frame = Buffer.concat([Buffer.from('fffbe004', 'hex'), Buffer.alloc(1040)]);
const audio = Buffer.concat(Array.from({ length: 8 }, () => frame));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function fixture(name, prefix = Buffer.alloc(1044)) {
  const file = path.join(root, name + '.mp3');
  await fs.writeFile(file, Buffer.concat([prefix, audio]));
  return file;
}
test('TagLib rebuild removes metadata and zero padding, preserving exact audio and a full backup', async () => {
  const file = await fixture('padding');
  let tags = File.createFromPath(file, undefined, ReadStyle.None);
  try {
    tags.tag.title = 'Discarded title';
    tags.tag.performers = ['Discarded performer'];
    tags.tag.album = 'Discarded album';
    tags.save();
  } finally {
    tags.dispose();
  }
  const original = await fs.readFile(file);
  assert.throws(() => File.createFromPath(file), /MPEG audio header not found/);
  const result = await rebuildTrackTags(file);
  assert.deepEqual(await fs.readFile(result.backupPath), original);
  assert.equal(result.removedPadding, 1044);
  assert.equal(result.audioHash, hash(audio));
  tags = File.createFromPath(file);
  try {
    assert(tags.tag.isEmpty);
    assert(tags.properties.durationMilliseconds > 0);
    tags.tag.title = 'New title';
    tags.tag.performers = ['New performer'];
    tags.save();
  } finally {
    tags.dispose();
  }
  tags = File.createFromPath(file);
  try {
    assert.equal(tags.tag.title, 'New title');
    assert.deepEqual(tags.tag.performers, ['New performer']);
    const bytes = await fs.readFile(file);
    assert.equal(hash(bytes.subarray(tags.mediaStartPosition, tags.mediaEndPosition)), hash(audio));
  } finally {
    tags.dispose();
  }
});
test('repair preserves every tag byte, embedded artwork and audio, including ID3v1', async () => {
  const file = await fixture('preserve-tags');
  const picture = path.join(root, 'art.png');
  await fs.copyFile(new URL('../build/icon.png', import.meta.url), picture);
  let tags = File.createFromPath(file, undefined, ReadStyle.None);
  try {
    tags.getTag(TagTypes.Id3v1, true);
    tags.tag.title = 'Keep this title';
    tags.tag.performers = ['Keep this performer'];
    tags.tag.album = 'Keep this album';
    tags.tag.comment = 'Keep this comment';
    tags.tag.pictures = [Picture.fromPath(picture)];
    tags.save();
  } finally {
    tags.dispose();
  }
  const before = await fs.readFile(file);
  const snapshot = await readRepairSnapshot(file);
  assert.throws(() => File.createFromPath(file), /MPEG audio header not found/);
  const result = await repairTrackTags(file);
  assert.deepEqual(await fs.readFile(result.backupPath), before);
  assert.deepEqual(await readRepairSnapshot(file), snapshot);
  tags = File.createFromPath(file);
  try {
    assert.equal(tags.tag.title, 'Keep this title');
    assert.equal(tags.tag.album, 'Keep this album');
    assert.equal(tags.tag.comment, 'Keep this comment');
    assert.deepEqual(tags.tag.performers, ['Keep this performer']);
    assert.equal(tags.tag.pictures.length, 1);
    assert.equal(
      hash(Buffer.from(tags.tag.pictures[0].data.toByteArray())),
      hash(await fs.readFile(picture))
    );
  } finally {
    tags.dispose();
  }
});
test('repair never falls back to blank rebuilding when it cannot repair safely', async () => {
  for (const [name, prefix] of [
    ['already-readable', Buffer.alloc(0)],
    ['unknown-repair', Buffer.from('Unknown data')]
  ]) {
    const file = await fixture(name, prefix);
    if (name === 'unknown-repair') {
      const bytes = await fs.readFile(file);
      bytes[prefix.length + 4] = 1; // First frame refers to data outside the retained stream.
      await fs.writeFile(file, bytes);
    }
    const before = await fs.readFile(file);
    await assert.rejects(
      repairTrackTags(file),
      /No supported leading-data|Structural repair refused/
    );
    assert.deepEqual(await fs.readFile(file), before);
  }
});

test('Xing VBR information does not confuse the consecutive-frame verification', async () => {
  const first = Buffer.from(frame);
  first.write('Xing', 36, 'ascii');
  first.writeUInt32BE(3, 40);
  first.writeUInt32BE(8, 44);
  first.writeUInt32BE(audio.length, 48);
  const vbrAudio = Buffer.concat([first, audio.subarray(frame.length)]);
  const file = path.join(root, 'vbr.mp3');
  await fs.writeFile(file, Buffer.concat([Buffer.alloc(1044), vbrAudio]));
  const result = await rebuildTrackTags(file);
  assert.equal(result.audioHash, hash(vbrAudio));
  const opened = File.createFromPath(file);
  try {
    assert.match(opened.properties.description, /VBR/);
  } finally {
    opened.dispose();
  }
});

test('unknown nonzero data or missing frames are refused without changing the file', async () => {
  const file = await fixture('unknown', Buffer.from('Unknown data'));
  const original = await fs.readFile(file);
  await assert.rejects(rebuildTrackTags(file), /cannot be verified/);
  assert.deepEqual(await fs.readFile(file), original);
  assert(!(await fs.readdir(root)).some((name) => name.startsWith('unknown.mp3.mm-tag-backup')));
});
test('a concurrently changed file is retained and the pre-change backup remains available', async () => {
  const file = await fixture('concurrent');
  const original = await fs.readFile(file);
  const newer = Buffer.concat([original, Buffer.from('new external change')]);
  let backup;
  await assert.rejects(
    rebuildTrackTags(file, {
      onBackup: (value) => {
        backup = value;
        writeFileSync(file, newer);
      }
    }),
    /source file changed/
  );
  assert.deepEqual(await fs.readFile(file), newer);
  assert.deepEqual(await fs.readFile(backup), original);
  // A separate failure at the backup callback must leave the original untouched.
  const other = await fixture('callback-failure');
  const otherBefore = await fs.readFile(other);
  await assert.rejects(
    rebuildTrackTags(other, {
      onBackup: () => {
        throw new Error('Simulated interruption');
      }
    }),
    /Simulated interruption/
  );
  assert.deepEqual(await fs.readFile(other), otherBefore);
  assert(backup);
});
test('unsupported formats and excessive padding are refused', async () => {
  const wav = path.join(root, 'audio.wav');
  await fs.writeFile(wav, audio);
  await assert.rejects(rebuildTrackTags(wav), /MP3/);
  const excessive = await fixture('excessive', Buffer.alloc(1024 * 1024 + 1));
  await assert.rejects(rebuildTrackTags(excessive), /Padding exceeds/);
});

test('extended recovery reads past unknown bytes without changing tags, artwork, or audio', async () => {
  const file = await fixture('extended', Buffer.alloc(1035, 7));
  let tags = File.createFromPath(file, undefined, ReadStyle.None);
  try {
    tags.tag.title = 'Keep this title';
    tags.tag.performers = ['Keep performer'];
    tags.save();
  } finally {
    tags.dispose();
  }
  const before = await fs.readFile(file);
  assert.equal((await readRepairSnapshot(file)).audioHash, hash(audio));
  const recovered = readExtendedMpeg(file);
  try {
    assert.equal(recovered.file.tag.title, 'Keep this title');
    assert.equal(recovered.skippedBytes, 1035);
    assert(recovered.properties.durationMilliseconds > 0);
  } finally {
    recovered.file.dispose();
  }
  assert.deepEqual(await fs.readFile(file), before);
  assert(!(await fs.readdir(root)).some((name) => name.startsWith('extended.mp3.mm-tag-backup')));
});

test('extended recovery rejects isolated sync patterns, truncated audio and headers beyond its bound', async () => {
  const far = await fixture('too-far', Buffer.alloc(64 * 1024 + 100, 7));
  assert.throws(() => readExtendedMpeg(far), /64 KiB/);
  const isolated = path.join(root, 'isolated.mp3');
  await fs.writeFile(isolated, Buffer.concat([Buffer.alloc(1035, 7), frame, Buffer.alloc(5000)]));
  assert.throws(() => readExtendedMpeg(isolated), /64 KiB/);
  const truncated = path.join(root, 'truncated.mp3');
  await fs.writeFile(
    truncated,
    Buffer.concat([Buffer.alloc(1035, 7), frame, frame, frame, frame.subarray(0, 100)])
  );
  assert.throws(() => readExtendedMpeg(truncated), /64 KiB/);
});

test('structural repair preserves raw tags, artwork, trailing tags and every retained audio byte', async () => {
  for (const length of [19, 1035, 4097]) {
    const file = await fixture('structural-' + length, Buffer.alloc(length, 7));
    const picture = path.join(root, 'structural-art.png');
    await fs.copyFile(new URL('../build/icon.png', import.meta.url), picture);
    const tags = File.createFromPath(file, undefined, ReadStyle.None);
    let boundary;
    try {
      tags.getTag(TagTypes.Id3v1, true);
      tags.tag.title = 'Preserved title';
      tags.tag.pictures = [Picture.fromPath(picture)];
      tags.save();
      boundary = tags.mediaStartPosition;
    } finally {
      tags.dispose();
    }
    const original = await fs.readFile(file);
    const snapshot = await readRepairSnapshot(file);
    const result = await repairTrackTags(file);
    assert.equal(result.structural, true);
    assert.deepEqual(await fs.readFile(result.backupPath), original);
    assert.deepEqual(
      await fs.readFile(file),
      Buffer.concat([original.subarray(0, boundary), original.subarray(boundary + length)])
    );
    assert.deepEqual(await readRepairSnapshot(file), snapshot);
    const normal = File.createFromPath(file);
    try {
      assert.equal(normal.tag.title, 'Preserved title');
      assert.equal(normal.tag.pictures.length, 1);
    } finally {
      normal.dispose();
    }
  }
});

test('structural repair refuses incomplete chains and bit reservoir dependencies without backups or writes', async () => {
  const dependency = Buffer.from(audio);
  dependency[4] = 1; // MPEG1 main_data_begin = 2: bytes before the first retained frame.
  const unsupported = Buffer.from(audio);
  unsupported[frame.length * 5 + 2] = 0; // Free-format frame late in the stream.
  for (const [name, payload] of [
    ['truncated-tail', audio.subarray(0, audio.length - 1)],
    [
      'internal-data',
      Buffer.concat([
        audio.subarray(0, frame.length * 5),
        Buffer.from('bad'),
        audio.subarray(frame.length * 5)
      ])
    ],
    ['earlier-audio', Buffer.concat([frame, Buffer.from('unknown gap'), audio])],
    ['reservoir-dependency', dependency],
    ['late-free-format', unsupported]
  ]) {
    const file = path.join(root, name + '.mp3');
    const before = Buffer.concat([Buffer.alloc(1035, 7), payload]);
    await fs.writeFile(file, before);
    await assert.rejects(repairTrackTags(file), /Structural repair refused/);
    assert.deepEqual(await fs.readFile(file), before);
    assert(
      !(await fs.readdir(root)).some((value) => value.startsWith(name + '.mp3.mm-tag-backup'))
    );
  }
});

test('structural repair checks MPEG2 frame sizes, CRC side-info offsets and VBR frame sizes', async () => {
  const lowFrame = Buffer.concat([Buffer.from('fff38004', 'hex'), Buffer.alloc(204)]); // MPEG2, 64 kbps, 22.05 kHz.
  const protectedFrame = Buffer.from(frame);
  protectedFrame[1] &= 254; // CRC present: side info starts after the two checksum bytes.
  protectedFrame[4] = 255;
  protectedFrame[5] = 255; // CRC bytes are not reservoir references.
  const vbrFrame = Buffer.concat([Buffer.from('fffbc004', 'hex'), Buffer.alloc(727)]); // 224 kbps, 44.1 kHz.
  for (const [name, payload] of [
    ['mpeg2', Buffer.concat(Array(8).fill(lowFrame))],
    ['crc', Buffer.concat(Array(8).fill(protectedFrame))],
    ['vbr-structural', Buffer.concat([frame, vbrFrame, frame, vbrFrame, frame, vbrFrame])]
  ]) {
    const file = path.join(root, name + '.mp3');
    await fs.writeFile(file, Buffer.concat([Buffer.alloc(1035, 7), payload]));
    const result = await repairTrackTags(file);
    assert.equal(result.structural, true);
    assert.equal(result.audioHash, hash(payload));
  }
});

test('restore retains original backup and a safety copy including edits saved after repair', async () => {
  const file = await fixture('restore-original');
  const original = await fs.readFile(file);
  const repaired = await repairTrackTags(file);
  const opened = File.createFromPath(file);
  try {
    opened.tag.title = 'Edited after repair';
    opened.save();
  } finally {
    opened.dispose();
  }
  const beforeRestore = await fs.readFile(file);
  const restored = await restoreTrackBackup(file, {
    backupPath: repaired.backupPath,
    originalHash: hash(original)
  });
  assert.deepEqual(await fs.readFile(file), original);
  assert.deepEqual(await fs.readFile(restored.safetyPath), beforeRestore);
  assert.deepEqual(await fs.readFile(repaired.backupPath), original);
});

test('restore refuses modified/missing backups and concurrent changes without overwriting current audio', async () => {
  const file = await fixture('restore-refusals');
  const original = await fs.readFile(file);
  const repaired = await repairTrackTags(file);
  const record = { backupPath: repaired.backupPath, originalHash: hash(original) };
  const current = await fs.readFile(file);
  await fs.writeFile(record.backupPath, 'tampered backup');
  await assert.rejects(restoreTrackBackup(file, record), /backup changed/);
  assert.deepEqual(await fs.readFile(file), current);
  await fs.writeFile(record.backupPath, original);
  const newer = Buffer.concat([current, Buffer.from('external edit')]);
  await assert.rejects(
    restoreTrackBackup(file, record, {
      onSafety() {
        writeFileSync(file, newer);
      }
    }),
    /current file changed/
  );
  assert.deepEqual(await fs.readFile(file), newer);
  await assert.rejects(
    restoreTrackBackup(file, record, {
      onSafety() {
        throw new Error('Journal failure');
      }
    }),
    /Journal failure/
  );
  assert.deepEqual(await fs.readFile(file), newer);
  await fs.rm(record.backupPath);
  await assert.rejects(restoreTrackBackup(file, record), /ENOENT/);
  assert.deepEqual(await fs.readFile(file), newer);
});
