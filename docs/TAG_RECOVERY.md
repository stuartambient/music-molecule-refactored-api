# MP3 tag recovery

Available in the worktree tag editor after a Track Error or failed/unfinished save.
MP3 only. AG Grid and the individual Tracks/Playlist form offer **Repair tags…**
first, with **Rebuild tags…** as a separate last resort. Failed-save reports offer
the same actions. All operations share the existing serialized tag-save queue.

## Repair tags

Repair preserves raw starting tags, trailing tags, embedded artwork and every
retained audio byte. It keeps unsaved drafts and undo/redo, preserves likes, and
refreshes catalog fields and open editors from the verified repaired file. It
never automatically creates blank tags.

The first path removes verified leading zero padding (up to 1 MiB), using the
existing three-header boundary check. It does not change the retained payload.

When that path encounters a nonzero leading block, structural repair searches
at most 64 KiB beyond the declared tag boundary using node-taglib-sharp's MPEG
header reader. Four consecutive complete Layer III frames establish a candidate.
The entire candidate stream must then consist of complete, contiguous frames
through the known trailing-tag boundary. Version, sample rate and channel count
must remain consistent. Per-frame bitrate/padding determine each frame length,
so CBR and ordinary VBR are supported. Free-format, reserved or inconsistent
headers, incomplete frames, internal gaps and unexplained trailing bytes are
refused. A plausible earlier audio frame in the leading block also causes refusal,
so a later clean sequence cannot silently replace earlier audio. The first retained frame must have no bit-reservoir dependency on bytes
before it, and subsequent backward references cannot exceed preceding retained
main-data capacity. CRC-bearing frames use the correct side-information offset;
this is structural validation, not a full audio decode or a CRC integrity test.

Only the leading block is removed, using node-taglib-sharp's removeBlock on a
temporary copy. No audio frame, tag block or artwork is rewritten. The complete
retained stream is validated again, all preservation hashes must match, and the
normal node-taglib-sharp reader must accept the result before replacement.
There is no hard-coded block length/content or album-specific exception. This
is not a full equivalent of foobar's general stream reconstruction, and does not
repair corruption inside the audio stream or correct VBR headers.

## Backups and verification

A full original backup is retained beside the file as
`<original filename>.mm-tag-backup-<unique ID>.bak`. The save result shows its path.
A temporary `.tmp` copy is also made alongside the original; neither extension is
an audio scan target. Source and backup hashes are checked, starting/ending tags
and audio are compared before/after, files are flushed, and the original is
checked for external changes before replacement. Backup files are not removed
automatically. Restore manually only while the audio file is not open, then
refresh its catalog entry.

Failure before replacement leaves the original in place. A file held open by
another program may prevent replacement; stop playback or close that program
before retrying. There is no automatic stop, bulk repair or duration comparison.

If the physical repair succeeds but catalog refresh fails, its durable
unfinished-save record retains the backup path and preservation hashes. **Recheck
files** retries verification/catalog refresh without writing the music again.
Later external edits are not silently accepted as a completed recovery. Track
Error clears only after repair verification and catalog refresh succeed.

## Read-only recovery

When structural validation refuses a nonzero boundary, Repair tags can still
recover readable metadata/audio properties with the bounded four-header reader.
It reports **Metadata/audio information recovered; file unchanged**. Track Error
and the editing restriction remain. Likes, drafts and existing unfinished-save
records stay intact. No new backup is needed because no music file is written.
An ordinary scan may report the original structure error again. Write, lock,
replacement and hash failures do not silently switch to read-only success.

## Rebuild tags

A separate last-resort confirmation explains that all metadata/artwork will be
removed, resulting in blank tags. It retains a full original backup, preserves
audio bytes and likes, and discards only this track's old drafts/undo/redo after
success. It retains the zero-padding boundary rule and refuses nonzero prefixes;
try Repair tags first. A failed catalog refresh remains in unfinished saves.

## Validation samples

Experiments use disposable copies, never the user's original or foobar folders.
All 15 supplied tracks with a 1,035-byte nonzero prefix produced byte-identical
results to foobar's Rebuild MP3 stream, including all tags/artwork and all 101,661
complete audio frames. Backups matched originals. This is one defect repeated
across 15 tracks; synthetic refusal/format/concurrency tests supplement it.


## A failed edit reveals a replaced damaged file

When normal tag verification reports node-taglib-sharp's CorruptFileError and a
second metadata read reports the same error against stable file stats, save only
the Track Error immediately. Keep last-known metadata, likes and timestamps.
Send the updated catalog row to the originating editor, other open editors and
main lists. The failed edit stays in unfinished saves, and the result explicitly
says **Catalog: Track Error recorded**. Permission/lock, setter, validation and
database failures alone do not classify the audio as corrupt. Failure to persist
the Track Error remains a catalog failure and retains the unfinished save.

Repair from the result uses the same confirmed backup/preservation/catalog path
as repair on a row. Physical repair and catalog refresh clear Track Error and
unlock the row; current unsaved drafts remain for an explicit later save. This
does not add automatic same-path replacement detection or change scan/date
comparison behavior.


## Restore original after repair

New physical repairs retain a catalog record of the original backup and its full
SHA-256, separate from unfinished saves. Schema version 2 adds this support table;
the normal migration process snapshots an existing catalog before upgrading.
Successful repairs show **Restore original…** in place of repair actions, and
**Review backups** remains in the editor after dismissing the latest result or
reopening the app. The latest repair backup for each track is offered. A missing
backup is omitted on reload; a changed backup fails hash verification at restore.
Completed repairs from before this feature have no recorded restore link; run a
new repair on an unrepaired copy to test the new action.

Restoration requires explicit confirmation that saved tag edits since repair
will be replaced. The current file is first copied to a unique
`<filename>.mm-before-restore-<ID>.bak` and verified. The original backup is copied
to a same-directory temporary file and verified against the recorded hash. A
durable restore job is committed before replacement, and concurrent source
changes prevent replacement. Backups and safety copies are retained; only the
operation's temporary file is cleaned up automatically.

After restoration, the original file's metadata refreshes the same catalog row,
keeping identity/likes and unsaved editor drafts. Readable tags can be recovered
with the extended reader while recording the original normal-reader Track Error.
That error locks edits and makes Repair tags available again. The restored backup
is removed from the active restore list, not deleted from disk. The result lists
the safety copy and any restored Track Error.

A catalog failure after physical restoration stays in unfinished saves. Recheck
files verifies the original hash and retries only the catalog update; it never
repeats the file replacement. Forgetting an unfinished save does not remove a
repair-backup record. Ordinary later tag saves also leave restore access intact.


Individual forms scope backup review, latest save results and unfinished saves to
the current track. Changing tracks clears the prior result/view, and late results
for a different track do not appear in the new form. Its recheck action targets
only that track's unfinished save. AG Grid retains its complete batch/report and
backup lists. These display changes do not delete any backup or recovery record.
