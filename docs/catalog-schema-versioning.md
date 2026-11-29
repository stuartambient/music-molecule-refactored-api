# Catalog schema versioning

The catalog's structural version is recorded in SQLite's `PRAGMA user_version`.
This is independent of the application's package version.

| Catalog version | Meaning                                                                |
| --------------- | ---------------------------------------------------------------------- |
| 0               | An existing unversioned catalog, or a new empty database               |
| 1               | The current tracks, albums, roots and tag-save recovery journal layout |

Version 1 adopts the existing layout. It keeps track/album IDs, paths, metadata,
likes, error markers, cover selections, root settings and unfinished tag-save jobs.
It does not merge duplicates, add unique track/album path constraints, edit audio
files or rescan folders. A missing tag-save journal is created even if no tag edit
has been made yet. Unrelated databases and incompatible legacy table layouts are
refused instead of guessed at or rebuilt.

## Startup and snapshots

Startup checks compatibility before configuring the database connection, then
checks integrity. If upgrades are pending and the database contains user tables,
a standalone snapshot is created before migrating. SQLite `VACUUM INTO` is used
so committed WAL contents are included; this is not a raw copy of an open `.db`.
The completed snapshot is flushed before migrations begin. The original database's
rows and row IDs are not rewritten by the snapshot.

Snapshots are stored under:

```text
<configured backup directory>/schema-upgrades/schema-<timestamp>-v<old>-to-v<new>-<unique-id>.db
```

The configured directory is the same one used for startup backups; development
normally uses `src/db/backups`. See [setup](../README.md) for environment overrides
and packaged data locations. These upgrade snapshots are separate from rotating
`backup-*.db` files and are retained until deliberately removed. They are not
automatically selected by the Restore Latest Healthy Backup button. Keep them
until the upgraded catalog has been verified.

New empty catalogs do not need a pre-upgrade snapshot. Existing large catalogs can
take longer on the first upgraded launch while the snapshot is written; sufficient
space is required for that additional database copy. If it cannot be created, no
schema upgrade is committed. Successful upgrades log their version change and
snapshot location in the main-process console output.

## Atomic upgrades and compatibility

Pending migrations run in order under one immediate write transaction. Schema
changes, SQL data changes and version markers commit together. An exception,
lock failure or interruption rolls back the pending upgrade. A later launch can
retry; the safety snapshot remains available. Concurrent starts recheck the
version after obtaining the write lock so a completed migration is not replayed.

Current catalogs do not replay migrations or create repeated upgrade snapshots.
Required columns and primary keys are checked. Non-unique physical indexes are
maintained idempotently, including the case-sensitive path index needed on Linux;
rebuilding an index does not advance the logical schema version.

A newer catalog version is refused. The app shows an explanation and does not
attempt automatic repair, restore or downgrade. Failed schema upgrades also get
an explanation without being treated as ordinary corruption. Close the app,
resolve the reported issue, then relaunch. Ordinary corruption retains its existing
repair/restore flow. Newer-format backups are skipped during normal backup restore.
Active database workers check compatibility before catalog operations or tag writes;
workers never run migrations or advance the version themselves.

This protection applies to builds containing these checks; it cannot change the
behavior of older executables that predate schema-version checking. Avoid opening
a future upgraded catalog with such an executable. Keep production and dev catalog
paths separate.

## Adding a future migration

- Keep the version-1 DDL in `catalogSchema.js` unchanged. Add a numbered entry to
  `catalogMigrations` in `catalogMigrations.js`; versions must be contiguous.
- The migration should make explicit SQL changes and validate any new requirements.
  Do not put network calls, audio/tag writes or other external side effects in it:
  SQLite can only roll back database work.
- Preserve existing data unless a separately reviewed change explicitly requires
  conversion. Use additive changes where practical.
- Test a fresh install, each supported older version, repeat startup, failed and
  interrupted upgrades, backups, locks, and concurrent starts before release.
- Tag-save journal and root-table creation used by workers share the baseline DDL;
  startup owns version upgrades.

## Verification and manual dev check

`npm test` includes `testCatalogMigrations.mjs` and startup/recovery integration
checks. Synthetic catalogs cover preservation of likes/errors/covers/duplicate
paths/journal jobs, WAL snapshots, idempotency, multi-step rollback, backup failures,
unsupported schemas, locking, simultaneous starts and worker termination during an
upgrade. The real tag-save worker is also checked for refusal before writing audio
when the catalog version is newer.

`npm run test:ui` includes `testStartupGuard.cjs`: incompatible/update-failed
catalogs show explanations without invoking repair or restore; ordinary corruption
still uses the existing recovery flow. Tests use temporary catalogs and generated
files, never the configured personal catalog.

For a manual check, restart the dev app. Confirm familiar tracks, likes, albums
and any unfinished tag-save records remain available. The first launch of an
unversioned existing catalog should log an upgrade to version 1 and create a safety
snapshot. Close and relaunch: it should open normally without another migration
snapshot. No intentional failure against your real catalog is needed.
