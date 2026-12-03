import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { getTagInfo, getCatalogTagInfo } from '../src/main/musicMetadata.js';
import { parseMeta } from '../src/main/utility/utils.js';

const uint32 = (value, little = false) => {
  const data = Buffer.alloc(4);
  if (little) data.writeUInt32LE(value);
  else data.writeUInt32BE(value);
  return data;
};
const text = (value) => {
  const data = Buffer.from(value);
  return Buffer.concat([uint32(data.length, true), data]);
};
function page(data, sequence, flags, granule = 0) {
  const lacing = Array(Math.floor(data.length / 255)).fill(255);
  if (data.length % 255 || data.length === 0) lacing.push(data.length % 255);
  const header = Buffer.alloc(27);
  header.write('OggS');
  header[5] = flags;
  header.writeBigInt64LE(BigInt(granule), 6);
  header.writeUInt32LE(1, 14);
  header.writeUInt32LE(sequence, 18);
  header[26] = lacing.length;
  const output = Buffer.concat([header, Buffer.from(lacing), data]);
  let crc = 0;
  for (const byte of output) {
    crc ^= byte << 24;
    for (let i = 0; i < 8; i++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  }
  output.writeUInt32LE(crc >>> 0, 22);
  return output;
}
function opusWithLargePicture() {
  const image = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8X8AAAAASUVORK5CYII=',
    'base64'
  );
  const mime = Buffer.from('image/png'),
    description = Buffer.from('Artwork '.repeat(25000));
  const picture = Buffer.concat([
    uint32(3),
    uint32(mime.length),
    mime,
    uint32(description.length),
    description,
    uint32(1),
    uint32(1),
    uint32(24),
    uint32(0),
    uint32(image.length),
    image
  ]);
  const comments = [
    'TITLE=Fixture track',
    'ARTIST=Fixture artist',
    'ALBUM=Fixture album',
    'METADATA_BLOCK_PICTURE=' + picture.toString('base64')
  ];
  const tags = Buffer.concat([
    Buffer.from('OpusTags'),
    text('music-molecule test'),
    uint32(comments.length, true),
    ...comments.map(text)
  ]);
  const head = Buffer.alloc(19);
  head.write('OpusHead');
  head[8] = 1;
  head[9] = 2;
  head.writeUInt16LE(312, 10);
  head.writeUInt32LE(48000, 12);
  const pages = [page(head, 0, 2)];
  // More than 12 Ogg pages reproduces the old reader's premature cutoff.
  const chunk = 255 * 16;
  for (let offset = 0; offset < tags.length; offset += chunk) {
    const part = tags.subarray(offset, offset + chunk);
    pages.push(page(part, pages.length, offset ? 1 : 0, offset + chunk < tags.length ? -1 : 0));
  }
  pages.push(page(Buffer.from([0xf8, 0xff, 0xfe]), pages.length, 4, 48312));
  return { data: Buffer.concat(pages), image };
}

test('multi-page Opus artwork reads completely and catalog keeps TagLib tags and duration', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'music-opus-metadata-'));
  const file = path.join(root, 'fixture.opus');
  try {
    const { data, image } = opusWithLargePicture();
    fs.writeFileSync(file, data);
    const info = await getTagInfo(file);
    assert.equal(info.warnings, false);
    const picture = info.tags.vorbis.find((tag) => tag.id === 'METADATA_BLOCK_PICTURE').value;
    assert.deepEqual(Buffer.from(picture.data), image);
    const [entry] = await parseMeta([file], 'new', () => root);
    assert.equal(entry.error, null);
    assert.equal(entry.title, 'Fixture track');
    assert.equal(entry.performers, 'Fixture artist');
    assert.equal(entry.album, 'Fixture album');
    assert.ok(entry.duration > 0);
    assert.equal(entry.pictures, 1);
    assert.equal(entry.tagWarnings, 0);
  } finally {
    fs.unlinkSync(file);
    fs.rmdirSync(root);
  }
});

test('secondary check failure becomes a warning while strict verification still rejects', async () => {
  const messages = [];
  const fail = async () => {
    throw new Error('secondary decoder failed');
  };
  assert.deepEqual(
    await getCatalogTagInfo('fixture.opus', fail, (message) => messages.push(message)),
    { warnings: true, tags: {} }
  );
  assert.match(messages[0], /secondary decoder failed/);
  const healthy = { warnings: false, tags: { vorbis: [] } };
  assert.equal(await getCatalogTagInfo('fixture.opus', async () => healthy), healthy);
  await assert.rejects(getTagInfo(path.join(os.tmpdir(), 'missing-opus-metadata-fixture.opus')));
});
