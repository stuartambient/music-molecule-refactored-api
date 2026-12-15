import fs from 'node:fs/promises';
import { createReadStream, constants } from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import {
  File,
  FileAccessMode,
  ReadStyle,
  TagTypes,
  MpegAudioHeader,
  MpegVersion
} from 'node-taglib-sharp';

const MAX_PADDING = 1024 * 1024;
async function digest(file, start = 0, end) {
  const hash = createHash('sha256');
  if (end === start) return hash.digest('hex');
  for await (const bytes of createReadStream(file, {
    start,
    ...(end === undefined ? {} : { end: end - 1 })
  }))
    hash.update(bytes);
  return hash.digest('hex');
}

// Only remove proven zero padding. Nonzero/unknown material must never be guessed away.
function inspect(filePath) {
  let file;
  try {
    file = File.createFromPath(filePath, 'taglib/mp3', ReadStyle.None);
    file.mode = FileAccessMode.Read;
    const start = file.mediaStartPosition,
      end = file.mediaEndPosition;
    if (end <= start) throw new Error('No audio payload was found.');
    file.seek(start);
    const padding = file.readBlock(Math.min(MAX_PADDING + 4, end - start));
    let skipped = 0;
    while (skipped < padding.length && padding.get(skipped) === 0) skipped++;
    if (skipped > MAX_PADDING) throw new Error('Padding exceeds the supported recovery limit.');
    const audioStart = start + skipped;
    let at = audioStart;
    let first;
    for (let index = 0; index < 3; index++) {
      if (at + 4 > end) throw new Error('Not enough audio frames to verify this file.');
      const header = MpegAudioHeader.fromFile(file, at, at + 4, end - audioStart);
      if (!header || header.layer !== 3)
        throw Object.assign(
          new Error(
            'Audio cannot be verified safely at the tag boundary. The file was not replaced.'
          ),
          { code: 'UNVERIFIED_MPEG_BOUNDARY' }
        );
      if (
        first &&
        (first.version !== header.version || first.audioSampleRate !== header.audioSampleRate)
      )
        throw new Error('Inconsistent audio frames at the tag boundary.');
      first ||= header;
      file.seek(at + 2);
      const rateAndPadding = file.readBlock(1).get(0);
      const padded = (rateAndPadding >> 1) & 1;
      // A VBR header reports the whole-stream average; frame stepping needs this frame's rate.
      const rates =
        header.version === MpegVersion.Version1
          ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
          : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
      const bitrate = rates[rateAndPadding >> 4];
      if (!bitrate)
        throw new Error('Free-format MP3 frame boundaries cannot be verified for recovery.');
      const coefficient = header.version === MpegVersion.Version1 ? 144000 : 72000;
      at += Math.floor((coefficient * bitrate) / header.audioSampleRate) + padded;
    }
    return { tagEnd: start, audioStart, end, skipped };
  } finally {
    file?.dispose();
  }
}

// Validate the entire retained stream before removing an unknown leading block.
// A local read window avoids one filesystem read per frame on large tracks.
function inspectRepair(filePath, fullStream = false) {
  if (!fullStream) {
    try {
      return inspect(filePath);
    } catch (error) {
      if (error.code !== 'UNVERIFIED_MPEG_BOUNDARY') throw error;
    }
  }
  let recovered;
  try {
    recovered = openExtendedMpeg(filePath);
    const file = recovered.file;
    const tagEnd = file.mediaStartPosition;
    const audioStart = tagEnd + recovered.skippedBytes;
    const end = file.mediaEndPosition;
    // Do not hide an earlier plausible complete audio frame by choosing a later
    // clean sequence. Such files need reconstruction beyond this leading repair.
    file.seek(tagEnd);
    const prefix = file.readBlock(recovered.skippedBytes);
    for (let offset = 0; offset + 4 <= prefix.length; offset++) {
      const b0 = prefix.get(offset),
        b1 = prefix.get(offset + 1),
        b2 = prefix.get(offset + 2),
        b3 = prefix.get(offset + 3);
      const version = (b1 >> 3) & 3,
        rateIndex = b2 >> 4,
        sampleIndex = (b2 >> 2) & 3;
      if (
        b0 !== 255 ||
        (b1 & 224) !== 224 ||
        version === 1 ||
        ((b1 >> 1) & 3) !== 1 ||
        !rateIndex ||
        rateIndex === 15 ||
        sampleIndex === 3 ||
        (b3 & 3) === 2
      )
        continue;
      const rates =
        version === 3
          ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
          : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
      const sampleRate =
        [44100, 48000, 32000][sampleIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
      const length =
        Math.floor(((version === 3 ? 144000 : 72000) * rates[rateIndex]) / sampleRate) +
        ((b2 >> 1) & 1);
      if (tagEnd + offset + length <= end)
        throw new Error('An earlier possible audio frame would be discarded.');
    }
    let windowStart = -1;
    let window;
    const byte = (at) => {
      if (at < audioStart || at >= end) throw new Error('Truncated audio frame.');
      if (!window || at < windowStart || at >= windowStart + window.length) {
        windowStart = at;
        file.seek(at);
        window = file.readBlock(Math.min(64 * 1024, end - at));
      }
      return window.get(at - windowStart);
    };
    let at = audioStart;
    let frames = 0;
    let first;
    let available = 0;
    while (at < end) {
      const h0 = byte(at),
        h1 = byte(at + 1),
        h2 = byte(at + 2),
        h3 = byte(at + 3);
      const version = (h1 >> 3) & 3,
        layer = (h1 >> 1) & 3;
      const rateIndex = h2 >> 4,
        sampleIndex = (h2 >> 2) & 3;
      if (
        h0 !== 255 ||
        (h1 & 224) !== 224 ||
        version === 1 ||
        layer !== 1 ||
        !rateIndex ||
        rateIndex === 15 ||
        sampleIndex === 3 ||
        (h3 & 3) === 2
      )
        throw new Error('The complete audio stream could not be validated.');
      const sampleRate =
        [44100, 48000, 32000][sampleIndex] / (version === 3 ? 1 : version === 2 ? 2 : 4);
      const channels = h3 >> 6 === 3 ? 1 : 2;
      if (
        first &&
        (first.version !== version ||
          first.sampleRate !== sampleRate ||
          first.channels !== channels)
      )
        throw new Error('The audio stream changes format.');
      first ||= { version, sampleRate, channels };
      const rates =
        version === 3
          ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
          : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
      const length =
        Math.floor(((version === 3 ? 144000 : 72000) * rates[rateIndex]) / sampleRate) +
        ((h2 >> 1) & 1);
      const sideStart = at + 4 + (h1 & 1 ? 0 : 2);
      const sideLength = version === 3 ? (channels === 1 ? 17 : 32) : channels === 1 ? 9 : 17;
      if (at + length > end || sideStart + sideLength > at + length)
        throw new Error('The audio stream has a truncated frame.');
      const backwards =
        version === 3 ? (byte(sideStart) << 1) | (byte(sideStart + 1) >> 7) : byte(sideStart);
      if (backwards > available)
        throw new Error('An audio frame depends on unavailable preceding data.');
      available = Math.min(
        version === 3 ? 511 : 255,
        available + at + length - sideStart - sideLength
      );
      at += length;
      frames++;
    }
    if (frames < 4) throw new Error('Not enough complete audio frames.');
    return { tagEnd, audioStart, end, skipped: recovered.skippedBytes, structural: true, frames };
  } catch (error) {
    throw Object.assign(new Error('Structural repair refused: ' + error.message), {
      code: 'UNVERIFIED_MPEG_BOUNDARY'
    });
  } finally {
    recovered?.file.dispose();
  }
}

export async function readRepairSnapshot(filePath) {
  const info = inspectRepair(filePath);
  return {
    startTagHash: await digest(filePath, 0, info.tagEnd),
    endTagHash: await digest(filePath, info.end),
    audioHash: await digest(filePath, info.audioStart, info.end)
  };
}

export function assertTagRepairNeeded(filePath) {
  const info = inspectRepair(filePath);
  if (!info.skipped) {
    const error = new Error('No supported leading-data issue was found. No tags were changed.');
    error.code = 'NO_REPAIR_NEEDED';
    throw error;
  }
  return info;
}

export async function repairTrackTags(filePath, options = {}) {
  return rebuildTrackTags(filePath, { ...options, preserveTags: true });
}

export async function rebuildTrackTags(
  filePath,
  { onBackup = () => {}, onReady = () => {}, preserveTags = false } = {}
) {
  if (path.extname(filePath).toLowerCase() !== '.mp3')
    throw new Error('Tag rebuilding is currently available for MP3 files only.');
  const stat = await fs.lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw new Error('Select a regular audio file, not a link.');
  await fs.access(filePath, constants.R_OK | constants.W_OK);
  const originalHash = await digest(filePath);
  const original = preserveTags ? assertTagRepairNeeded(filePath) : inspect(filePath);
  const preserved = preserveTags ? await readRepairSnapshot(filePath) : null;
  const audioHash = await digest(filePath, original.audioStart, original.end);
  const token = randomUUID();
  const backupPath = filePath + '.mm-tag-backup-' + token + '.bak';
  const temporary = path.join(path.dirname(filePath), '.mm-tag-rebuild-' + token + '.tmp');
  let backupCreated = false;
  try {
    await fs.copyFile(filePath, backupPath, constants.COPYFILE_EXCL);
    backupCreated = true;
    onBackup(backupPath);
    if ((await digest(backupPath)) !== originalHash)
      throw new Error('The file changed while its backup was being created.');
    await fs.copyFile(backupPath, temporary, constants.COPYFILE_EXCL);
    let file;
    try {
      file = File.createFromPath(temporary, 'taglib/mp3', ReadStyle.None);
      if (!preserveTags) {
        file.removeTags(TagTypes.AllTags);
        file.getTag(TagTypes.Id3v2, true);
        file.save();
      }
    } finally {
      file?.dispose();
    }
    // Reopen after rewriting, because the tag boundary can move during save.
    const rewritten = preserveTags ? inspectRepair(temporary) : inspect(temporary);
    if (rewritten.skipped) {
      try {
        file = File.createFromPath(temporary, 'taglib/mp3', ReadStyle.None);
        file.removeBlock(rewritten.tagEnd, rewritten.skipped);
      } finally {
        file?.dispose();
      }
    }
    let verified;
    try {
      verified = File.createFromPath(temporary, 'taglib/mp3');
      if (
        !verified.properties?.durationMilliseconds ||
        (!preserveTags && (!verified.tag.isEmpty || verified.tag.pictures.length))
      )
        throw new Error('The rebuilt tags did not pass verification.');
    } finally {
      verified?.dispose();
    }
    const finished = original.structural ? inspectRepair(temporary, true) : inspect(temporary);
    if (
      finished.skipped ||
      (await digest(temporary, finished.audioStart, finished.end)) !== audioHash
    )
      throw new Error(
        'Audio preservation verification failed. The original file was not replaced.'
      );
    if (
      preserved &&
      JSON.stringify(await readRepairSnapshot(temporary)) !== JSON.stringify(preserved)
    )
      throw new Error(
        'Metadata/artwork preservation verification failed. The original was not replaced.'
      );
    const current = await fs.lstat(filePath);
    if (!current.isFile() || current.isSymbolicLink() || (await digest(filePath)) !== originalHash)
      throw new Error('The source file changed during recovery. It was not replaced.');
    // Flush both verified files before replacing the original.
    for (const name of [backupPath, temporary]) {
      const handle = await fs.open(name, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    // Persist a restore record before the first replacement; callback failure
    // leaves the original in place. It activates only after save confirmation.
    await onReady({ backupPath, originalHash, repairedHash: await digest(temporary) });
    // Temp and original share a volume; rename replaces only after every verification passes.
    await fs.rename(temporary, filePath);
    return {
      backupPath,
      audioHash,
      removedPadding: original.skipped,
      structural: !!original.structural
    };
  } catch (error) {
    if (backupCreated) error.backupPath = backupPath;
    throw error;
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
}

// Explicit recovery only: never save, remove bytes, or relax the physical repair boundary.
export function readExtendedMpeg(filePath) {
  if (path.extname(filePath).toLowerCase() !== '.mp3')
    throw new Error('Extended recovery is available for MP3 files only.');
  return openExtendedMpeg(filePath);
}

// Internal temporary copies deliberately use a non-audio extension.
function openExtendedMpeg(filePath) {
  let file;
  try {
    file = File.createFromPath(filePath, 'taglib/mp3', ReadStyle.None);
    file.mode = FileAccessMode.Read;
    const start = file.mediaStartPosition;
    const end = file.mediaEndPosition;
    const limit = Math.min(end - 4, start + 64 * 1024);
    file.seek(start);
    const bytes = file.readBlock(Math.max(0, limit - start + 4));
    for (let candidate = start; candidate < limit; candidate++) {
      const offset = candidate - start;
      if (bytes.get(offset) !== 255 || (bytes.get(offset + 1) & 224) !== 224) continue;
      try {
        let first;
        let at = candidate;
        for (let index = 0; index < 4; index++) {
          if (at + 4 > end) throw new Error('Truncated frame sequence');
          const header = MpegAudioHeader.fromFile(file, at, at + 4, end - candidate);
          if (
            !header ||
            header.layer !== 3 ||
            (first &&
              (header.version !== first.version ||
                header.audioSampleRate !== first.audioSampleRate ||
                header.audioChannels !== first.audioChannels))
          )
            throw new Error('Inconsistent frames');
          first ||= header;
          file.seek(at + 2);
          const value = file.readBlock(1).get(0);
          const rates =
            header.version === MpegVersion.Version1
              ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0]
              : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
          const rate = rates[value >> 4];
          if (!rate) throw new Error('Unsupported frame size');
          at +=
            Math.floor(
              ((header.version === MpegVersion.Version1 ? 144000 : 72000) * rate) /
                header.audioSampleRate
            ) +
            ((value >> 1) & 1);
          if (at > end) throw new Error('Truncated frame');
        }
        if (!(first.durationMilliseconds > 0)) continue;
        // Ownership passes to parseMeta, which always disposes the file.
        const result = { file, properties: first, skippedBytes: candidate - start };
        file = null;
        return result;
      } catch {
        /* A sync-like byte pattern alone is not sufficient evidence. */
      }
    }
    throw new Error('No consistent audio frame sequence found within the 64 KiB recovery limit.');
  } finally {
    file?.dispose();
  }
}

export { digest as hashTrackFile };

export async function restoreTrackBackup(filePath, record, { onSafety = () => {} } = {}) {
  if (path.extname(filePath).toLowerCase() !== '.mp3')
    throw new Error('Restore is available for MP3 only.');
  for (const name of [filePath, record.backupPath]) {
    const info = await fs.lstat(name);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error('Restore requires regular files, not links.');
  }
  await fs.access(filePath, constants.R_OK | constants.W_OK);
  if ((await digest(record.backupPath)) !== record.originalHash)
    throw new Error('The original backup changed or is damaged. Nothing was restored.');
  const currentHash = await digest(filePath);
  const token = randomUUID();
  const safetyPath = filePath + '.mm-before-restore-' + token + '.bak';
  const temporary = path.join(path.dirname(filePath), '.mm-tag-restore-' + token + '.tmp');
  try {
    await fs.copyFile(filePath, safetyPath, constants.COPYFILE_EXCL);
    if ((await digest(safetyPath)) !== currentHash)
      throw new Error('The current file changed while making its safety copy.');
    await fs.copyFile(record.backupPath, temporary, constants.COPYFILE_EXCL);
    if ((await digest(temporary)) !== record.originalHash)
      throw new Error('The staged original did not match its backup.');
    for (const name of [safetyPath, temporary]) {
      const handle = await fs.open(name, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
    }
    await onSafety({ safetyPath, safetyHash: currentHash });
    const current = await fs.lstat(filePath);
    if (!current.isFile() || current.isSymbolicLink() || (await digest(filePath)) !== currentHash)
      throw new Error('The current file changed during restore. Nothing was replaced.');
    await fs.rename(temporary, filePath);
    return { safetyPath };
  } catch (error) {
    error.safetyPath = safetyPath;
    throw error;
  } finally {
    await fs.rm(temporary, { force: true }).catch(() => {});
  }
}
