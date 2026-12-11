import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { File, MpegAudioFileSettings, FlacFileSettings, TagTypes } from 'node-taglib-sharp';
import decodeTagTypes from '../decodeTagTypes.js';
import { getCatalogTagInfo } from '../musicMetadata.js';
import { flattenTagValue, getEncoderFieldsFromNative } from '../tags/utils.js';
import { ensureWritableWithStatus } from './ensureWritableWithStatus.js';
/* import { findRoot } from '../updateFilesWorker.js'; */

export function insertFiles(db, files) {
  const stmtCache = new Map();

  const getInsertStmt = (obj) => {
    const keys = Object.keys(obj).sort(); // stable order
    const cacheKey = keys.join(',');

    if (stmtCache.has(cacheKey)) {
      return stmtCache.get(cacheKey);
    }

    const cols = keys.map((k) => `"${k}"`).join(', ');
    const placeholders = keys.map((k) => '@' + k).join(', ');
    const sql = `INSERT INTO "audio-tracks" (${cols}) VALUES (${placeholders})`;

    const stmt = db.prepare(sql);
    stmtCache.set(cacheKey, stmt);
    return stmt;
  };

  try {
    const insertMany = db.transaction((files) => {
      for (const f of files) {
        // strip undefined only, allow nulls if explicit
        const cleaned = Object.fromEntries(Object.entries(f).filter(([_, v]) => v !== undefined));

        const stmt = getInsertStmt(cleaned);
        stmt.run(cleaned);
      }
    });

    insertMany(files);
    return { success: true, message: 'Files inserted successfully' };
  } catch (error) {
    console.error('Error inserting files:', error);
    return { success: false, message: `Error inserting files: ${error.message}` };
  }
}

export function updateFiles(db, files, errors = null) {
  const updatedRows = [];
  /*   let rowsForUI;
  if (errors) {
    const errorMap = new Map(errors.map((f) => [f.track_id, f.error]));

    rowsForUI = files.map((row) => ({
      ...row,
      error: errorMap.get(row.track_id) ?? row.error ?? null
    }));
  } else {
    rowsForUI = files;
  }
 */
  const stmtCache = new Map();

  /**
   * Helper function that generates (or retrieves from cache) an UPDATE statement
   * for a given object shape.
   *
   * If all objects in the `files` array include all columns, this will generate
   * one statement and reuse it. If some objects omit certain columns (e.g. partial
   * updates), then separate statements will be generated and cached by column set.
   *
   * @param {Object} obj - A file record with keys representing DB columns.
   * @returns {Statement} A prepared SQLite statement ready for execution.
   */
  const getUpdateStmt = (obj) => {
    // Get all keys except the primary key (WHERE condition key)
    const keys = Object.keys(obj)
      .filter((k) => k !== 'track_id') // exclude WHERE key
      .sort(); // sort for consistent cache key order

    // Create a cache key based on sorted column names
    const cacheKey = keys.join(',');

    /*   console.log('keys: ', keys, 'cacheKey: ', cacheKey); */

    // If a matching statement exists in cache, reuse it
    if (stmtCache.has(cacheKey)) {
      return stmtCache.get(cacheKey);
    }

    // Build the SQL string dynamically based on the object keys
    const assignments = keys.map((k) => `"${k}" = @${k}`).join(', ');
    const sql = `
UPDATE "audio-tracks"
SET ${assignments}
WHERE track_id = @track_id
RETURNING *`;

    // Prepare the statement and store it in the cache
    const stmt = db.prepare(sql);
    stmtCache.set(cacheKey, stmt);
    return stmt;
  };

  try {
    /**
     * Wrap the updates in a transaction to ensure atomicity.
     * If any update fails, the whole batch is rolled back.
     */
    const updateMany = db.transaction((files) => {
      for (const f of files) {
        // Remove undefined values only (leave explicit nulls intact)
        const cleaned = Object.fromEntries(Object.entries(f).filter(([_, v]) => v !== undefined));

        // Ensure primary key (track_id) is present
        if (!cleaned.track_id) {
          throw new Error('Missing track_id for update');
        }

        // Get the appropriate prepared statement for this file shape
        const stmt = getUpdateStmt(cleaned);

        // Execute the statement with the file's data
        /*  stmt.run(cleaned); */

        const updatedRow = stmt.get(cleaned);
        if (!updatedRow)
          throw new Error(`Track no longer exists in the catalog: ${cleaned.track_id}`);
        updatedRows.push(updatedRow);
      }
    });

    // Run the transaction
    updateMany(files);

    return { success: true, message: 'Files updated successfully', files: updatedRows };
  } catch (error) {
    // Handle and log any errors during the update process
    console.error('Error updating files:', error);
    return { success: false, message: `Error updating files: ${error.message}` };
  }
}

export function markTrackWriteError(db, trackId, errorMessage) {
  /* console.log('trackId: ', trackId, 'error: ', errorMessage); */
  const stmt = db.prepare(`
    UPDATE "audio-tracks"
    SET error = ?
    WHERE track_id = ?
  `);

  const result = stmt.run(errorMessage, trackId);
  /* console.log('db result: ', result); */
}

export function removeNullUndefinedWithReduce(obj) {
  return Object.entries(obj).reduce((acc, [key, value]) => {
    if (value !== null && value !== undefined && value !== '') {
      acc[key] = typeof value === 'object' ? removeNullUndefinedWithReduce(value) : value;
    }
    return acc;
  }, {});
}

export function checkDataType(entry) {
  /*  console.log('check data type: ', entry); */
  if (entry === undefined || entry === null) {
    return null;
  } else if (Array.isArray(entry)) {
    return entry.join(', ');
  } else if (typeof entry === 'object' && !Array.isArray(entry)) {
    return flattenTagValue(entry);
  } else if (typeof entry === 'string') {
    return entry;
  } else if (typeof entry === 'number') {
    return entry === 0 ? null : Number(entry);
  } else if (typeof entry === 'boolean') {
    if (entry === true) return 1;
    return 0;
  }
}

function normalizePerformers(value) {
  const splitOne = (s) =>
    s
      .split(/[;,]/)
      .map((x) => x.trim())
      .filter(Boolean);

  if (typeof value === 'string') return splitOne(value);

  if (Array.isArray(value)) {
    return value.flatMap((v) => (typeof v === 'string' ? splitOne(v) : []));
  }

  return value;
}

/* let newestRoots;
export function getRoots(db) {
  const roots = db.prepare('SELECT root FROM roots');

  newestRoots = roots.all().map((row) => row.root);
}

const findRoot = (file) => {
  for (const root of newestRoots) {
    if (file.startsWith(root)) {
      return root;
    }
  }
  return 'No root found';
}; */

async function checkWriteStatus(file) {
  const writeStatus = await ensureWritableWithStatus(file);
  console.log('write status: ', writeStatus);
  if (writeStatus.status === 'unwritiable') {
    return 'file is not writeable';
  }
  return null;
}

export async function parseMeta(files, op, findRoot, onProgress = () => {}, recoveryReader) {
  MpegAudioFileSettings.defaultTagTypes = TagTypes.Id3v2;
  FlacFileSettings.defaultTagTypes = TagTypes.Xiph;
  const filesMetadata = [];

  for (const file of files) {
    let myFile;
    try {
      const filePath = op === 'new' ? file : file.id;
      onProgress({
        phase: 'metadata',
        processed: filesMetadata.length,
        total: files.length,
        currentFile: filePath
      });
      const recovered = recoveryReader ? recoveryReader(filePath) : null;
      myFile = recovered?.file || (await File.createFromPath(filePath));
      const properties = recovered?.properties || myFile.properties;

      const mmInfo = await getCatalogTagInfo(filePath); // { warnings, tags: meta.native }
      const tagWarnings = mmInfo.warnings ? true : undefined;
      const { encoder, encoderSettings, encodedBy } = getEncoderFieldsFromNative(mmInfo.tags);

      const fileStats = await fs.promises.stat(filePath);
      filesMetadata.push({
        track_id: op === 'new' ? uuidv4() : file.track_id,
        root: findRoot(op === 'new' ? file : file.id),
        audiotrack: filePath /* op === 'new' ? file : file.audiotrack, */,
        modified: fileStats.mtimeMs || null,
        birthtime: fileStats.birthtime.toISOString() || null,
        ...(op === 'new' ? { like: 0 } : {}),
        albumArtists: checkDataType(myFile.tag.albumArtists),
        album: checkDataType(myFile.tag.album),
        audioBitrate: checkDataType(properties.audioBitrate),
        audioSampleRate: checkDataType(properties.audioSampleRate),
        beatsPerMinute: checkDataType(myFile.tag.beatsPerMinute),
        codecs: checkDataType(properties.description),
        composers: checkDataType(myFile.tag.composers),
        conductor: checkDataType(myFile.tag.conductor),
        copyright: checkDataType(myFile.tag.copyright),
        comment: checkDataType(myFile.tag.comment),
        disc: checkDataType(myFile.tag.disc),
        discCount: checkDataType(myFile.tag.discCount),
        description: checkDataType(myFile.tag.description),
        duration: checkDataType(properties.durationMilliseconds),
        encoder: checkDataType(encoder, 'encoder'),
        encodedBy: checkDataType(encodedBy, 'encoded_by'),
        encoderSettings: checkDataType(encoderSettings, 'encoder_settings'),
        error: recovered
          ? `Audio information recovered; file unchanged. Unverified tag/audio boundary (${recovered.skippedBytes} bytes before validated frames). Tag editing remains disabled.`
          : null,
        genres: checkDataType(myFile.tag.genres),
        isCompilation: checkDataType(myFile.tag.isCompilation),
        isrc: checkDataType(myFile.tag.isrc),
        lyrics: checkDataType(myFile.tag.lyrics),
        /* performers: checkDataType(normalizePerformers(myFile.tag.performers)), */
        performers: checkDataType(normalizePerformers(myFile.tag.performers)),
        performersRole: checkDataType(myFile.tag.performersRole),
        pictures: myFile.tag.pictures?.[0]?.data ? 1 : 0,
        publisher: checkDataType(myFile.tag.publisher),
        remixedBy: checkDataType(myFile.tag.remixedBy),
        replayGainAlbumGain: checkDataType(myFile.tag.replayGainAlbumGain) || null,
        replayGainAlbumPeak: checkDataType(myFile.tag.replayGainAlbumPeak) || null,
        replayGainTrackGain: checkDataType(myFile.tag.replayGainTrackGain) || null,
        replayGainTrackPeak: checkDataType(myFile.tag.replayGainTrackPeak) || null,
        tagTypes: checkDataType(decodeTagTypes(myFile.tagTypesOnDisk >>> 0).join(', ')),
        tagWarnings: tagWarnings ? 1 : 0,
        title: checkDataType(myFile.tag.title),
        track: checkDataType(myFile.tag.track),
        trackCount: checkDataType(myFile.tag.trackCount),
        year: checkDataType(myFile.tag.year)
      });
    } catch (error) {
      console.error(`Error processing file ${file}: ${error.message}`);

      let stats = null;
      try {
        stats = await fs.promises.stat(op === 'new' ? file : file.id);
      } catch {
        console.log('stats failed');
      }

      /*  const fileStats = await fs.promises.stat(op === 'new' ? file : file.id); */
      /*       filesMetadata.push({
        track_id: op === 'new' ? uuidv4() : file.track_id,
        root: findRoot(op === 'new' ? file : file.id),
        audiotrack: op === 'new' ? file : file.id,
        modified: fileStats.mtimeMs || null,
        birthtime: fileStats.birthtime.toISOString() || null,
        error: error.toString()
      }); */

      filesMetadata.push({
        track_id: op === 'new' ? uuidv4() : file.track_id,
        root: findRoot(op === 'new' ? file : file.id),
        audiotrack: op === 'new' ? file : file.id,
        modified: stats?.mtimeMs ?? null,
        birthtime: stats?.birthtime?.toISOString() ?? null,
        ...(op === 'new' ? { like: 0 } : {}),
        error: error.toString()
      });
    } finally {
      myFile?.dispose();
      onProgress({ phase: 'metadata', processed: filesMetadata.length, total: files.length });
    }
  }
  return filesMetadata;
}
export async function pruneBackups(dir, max = 10) {
  try {
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.startsWith('backup-') && f.endsWith('.db'))
      .map((f) => ({
        name: f,
        time: fs.statSync(path.join(dir, f)).mtime.getTime()
      }))
      .sort((a, b) => b.time - a.time); // newest first

    const old = files.slice(max);
    for (const file of old) {
      fs.unlinkSync(path.join(dir, file.name));
      console.log(`Pruned old backup: ${file.name}`);
    }
  } catch (err) {
    console.error('Backup pruning failed:', err.message);
  }
}

export function sanitizeTag(myFile) {
  const pics = myFile.tag.pictures;

  /*   const height = pics[0]._height;
  const width = pics[0]._width;
  const colorDepth = pics[0]._colorDepth;
  const data = pics[0]._data._bytes; */

  /* const buf = Buffer.from(pics[0]._data._bytes); */
  /*  console.log(height, width, colorDepth, data, data.length > 0); */
  /*  console.log('pics: ', pics); */

  if (!pics || !Array.isArray(pics)) return;

  myFile.tag.pictures = pics.filter((pic, i) => {
    try {
      const raw = pic?._data?._bytes; // this is the Uint8Array
      // optional debug:
      // console.log('pic', i, 'len:', raw?.length);
      return raw && raw.length > 0;
    } catch {
      return false;
    }
  });
}

export function isValidImageFile(path) {
  try {
    const stats = fs.statSync(path);
    if (stats.size === 0) return false;

    const buf = fs.readFileSync(path);

    // JPEG magic number
    if (buf.slice(0, 2).equals(Buffer.from([0xff, 0xd8]))) return true;

    // PNG magic number
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
      return true;

    // WebP magic
    if (buf.slice(0, 4).equals(Buffer.from('RIFF')) && buf.slice(8, 12).equals(Buffer.from('WEBP')))
      return true;

    // Add more formats if needed...

    return false;
  } catch {
    return false;
  }
}

export function findBadFrames(myFile) {
  const id3v2 = myFile.getTag(TagTypes.Id3v2, false);

  /* console.log('id3v2: ', id3v2); */

  /* if (!id3v2) return [];

  const badFrames = [];

  for (const frame of id3v2.frames) {
    try {
      frame.render();
      console.log('good frame: ', frame);
    } catch (err) {
      badFrames.push({
        frameId: frame.frameId,
        ownerIdentifier: frame.ownerIdentifier,
        description: frame.description,
        err: err.message,
        frame: frame.header
      });
    }
  }
  return badFrames; */
  return [];
}

export function extractMetadata(myFile) {
  const tag = myFile.tag;

  return {
    album: tag.album,
    albumArtists: tag.albumArtists,
    beatsPerMinute: tag.beatsPerMinute,
    comment: tag.comment,
    composers: tag.composers,
    conductor: tag.conductor,
    copyright: tag.copyright,
    description: tag.description,
    disc: tag.disc,
    discCount: tag.discCount,
    encodedBy: tag.encodedBy,
    encoder: tag.encoder,
    encoderSettings: tag.encoderSettings,
    genres: tag.genres,
    isCompilation: tag.isCompilation,
    isrc: tag.isrc,
    lyrics: tag.lyrics,
    performers: tag.performers,
    performersRole: tag.performersRole,
    pictures: tag.pictures, // you may clone later if needed
    publisher: tag.publisher,
    remixedBy: tag.remixedBy,
    replayGainAlbumGain: tag.replayGainAlbumGain,
    replayGainAlbumPeak: tag.replayGainAlbumPeak,
    replayGainTrackGain: tag.replayGainTrackGain,
    replayGainTrackPeak: tag.replayGainTrackPeak,
    title: tag.title,
    track: tag.track,
    trackCount: tag.trackCount,
    year: tag.year

    // Picture extraction (clone to avoid TagLib pointer issues)
  };
}

export function normalizeMetaValue(v) {
  if (v == null) return null;

  // Strings → OK
  if (typeof v === 'string') return v;

  // Arrays → join them
  if (Array.isArray(v)) return v.join(', ');

  // Numbers → convert to string for trim
  if (typeof v === 'number') return String(v);

  // Booleans → 1 or 0
  if (typeof v === 'boolean') return v ? '1' : '0';

  // Taglib-sharp Picture[] → we ignore here (your picture-location handles it)
  if (v.data && v.type) return v;

  // Last resort
  return String(v);
}
