// Canonical baseline DDL. Track and album paths intentionally remain non-unique.
export const createAlbumsTable = `CREATE TABLE IF NOT EXISTS albums (
    id PRIMARY KEY,
    rootlocation,
    foldername,
    fullpath,
    datecreated TEXT DEFAULT CURRENT_TIMESTAMP,
    img,
    birthtime,
    modified )`;

export const createAudioTracks = `CREATE TABLE IF NOT EXISTS "audio-tracks" (
    track_id PRIMARY KEY,
    root,
    audiotrack,
    modified,
    like,
    created_datetime TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    error,
    albumArtists,
    album,
    audioBitrate,
    audioSampleRate,
    beatsPerMinute,
    codecs,
    composers,
    conductor,
    copyright,
    comment,
    disc,
    discCount,
    description,
    duration,
    encoder,
    encodedBy,
    encoderSettings,
    genres,
    isCompilation,
    isrc,
    lyrics,
    performers,
    performersRole,
    pictures,
    publisher,
    remixedBy,
    replayGainAlbumGain,
    replayGainAlbumPeak,
    replayGainTrackGain,
    replayGainTrackPeak,
    tagWarnings,
    title,
    track,
    trackCount,
    year,
    birthtime,
    tagTypes
);`;

export const createRootsTable = `CREATE TABLE IF NOT EXISTS roots ( id INTEGER PRIMARY KEY AUTOINCREMENT, root TEXT UNIQUE)`;

export const createTagSaveJobsTable = `CREATE TABLE IF NOT EXISTS tag_save_jobs (
    track_id TEXT PRIMARY KEY, file_path TEXT NOT NULL, expected_json TEXT NOT NULL,
    phase TEXT NOT NULL, error TEXT, updated_at TEXT NOT NULL
  )`;

export const createTagRepairBackupsTable = `CREATE TABLE IF NOT EXISTS tag_repair_backups (
    track_id TEXT PRIMARY KEY, file_path TEXT NOT NULL, backup_path TEXT NOT NULL,
    original_hash TEXT NOT NULL, repaired_hash TEXT NOT NULL, status TEXT NOT NULL,
    safety_path TEXT, updated_at TEXT NOT NULL
  )`;

export const catalogTables = [
  ['audio-tracks', createAudioTracks],
  ['albums', createAlbumsTable],
  ['roots', createRootsTable],
  ['tag_save_jobs', createTagSaveJobsTable],
  ['tag_repair_backups', createTagRepairBackupsTable]
];

export function validateCatalogTables(db, { allowMissingJournal = false } = {}) {
  for (const [name, ddl] of catalogTables) {
    const columns = db.prepare('SELECT name, pk FROM pragma_table_info(?)').all(name);
    if (
      allowMissingJournal &&
      ['tag_save_jobs', 'tag_repair_backups'].includes(name) &&
      !columns.length
    )
      continue;
    const declared = ddl
      .slice(ddl.indexOf('(') + 1, ddl.lastIndexOf(')'))
      .split(',')
      .map((entry) => entry.trim());
    for (const declaration of declared) {
      const nameOfColumn = declaration.split(/\s+/)[0];
      const actual = columns.find((column) => column.name === nameOfColumn);
      if (!actual || (/PRIMARY KEY/i.test(declaration) && !actual.pk))
        throw new Error(
          `The catalog table ${name} has an unsupported structure (column ${nameOfColumn}).`
        );
    }
  }
}

// Physical indexes are idempotently maintained for the host platform. They do not
// constrain file paths or change the logical schema version when rebuilt.
export function ensureCatalogIndexes(db, platform) {
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_audio_tracks_audiotrack ON "audio-tracks"(audiotrack COLLATE NOCASE)'
  );
  if (platform !== 'win32')
    db.exec(
      'CREATE INDEX IF NOT EXISTS idx_audio_tracks_path_binary ON "audio-tracks"(audiotrack COLLATE BINARY)'
    );
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_audio_tracks_birthtime_id ON "audio-tracks"(birthtime, track_id)'
  );
  db.exec('CREATE INDEX IF NOT EXISTS idx_albums_birthtime_id ON albums(birthtime, id)');
  db.exec(
    'CREATE INDEX IF NOT EXISTS idx_albums_missing_cover_birthtime_id ON albums(birthtime, id) WHERE img IS NULL'
  );
}
