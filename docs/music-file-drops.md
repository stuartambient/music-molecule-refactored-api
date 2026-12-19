# Drag files and folders into Music Molecule

Drag one or more audio files or folders from Explorer (or your operating system's file manager):

- Drop onto the player's artwork or blank artwork area to append the selection,
  start its first newly added track, and keep Lists open or closed as before. Existing
  playlist entries remain, including repeated tracks. This matches Explorer Play.
- Drop onto **Lists / Playlist** to append without interrupting a playing or paused
  track. If no track is loaded, the first newly added track starts. In Compact mode,
  its Playlist panel stays open or closed as it was. Full-player Lists visibility is
  also preserved. This matches Explorer Add.

The player has no drop instructions or drop tooltips, and the mini player has no
extra drop-arrow control. Empty Playlist shows **No current playlist** while idle.
Interactive player surfaces accept drops, including the mini player's seek/volume
controls; window-drag surfaces still move the window. A border highlights the
artwork/playlist target during a file drag.

Files already cataloged use their existing metadata and likes. Other files are
marked **Temporary** and kept only in this application session: this operation
neither copies files nor changes tags, adds catalog entries or scans their folders.
The **Temporary** label is a status, not a button. Use the row's ellipsis menu and
**Remove from Playlist** to remove it. Temporary tracks have no tag-edit action;
likes are unavailable for them. In Lists/Playlist, removing the active entry selects
its next surviving entry from the beginning, preserving play/pause state. If there
is no following entry, playback stops and the selection clears. This also applies
in the mini player. Removing other entries leaves playback alone; removing a
Playlist row never advances playback sourced from Lists/Tracks or Lists/Albums. To catalog them, add/scan their folder through the normal
library controls and drop them again to pick up their catalog entries.

Both built-in playback and mpv can play the prepared files. Actual codec support
still depends on the selected playback engine. Unsupported file types, missing or
unreadable files, and metadata-reading failures are listed in the existing music
notification; valid files in a mixed drop still load. An entirely failed drop keeps
current playback and the Playlist. A delayed player drop cannot replace a newer
track selection.

Drops accept up to 10,000 selected files or folders. Folders load audio recursively
through the same loader as Explorer commands, with natural filename order within
folders, overlapping paths de-duplicated, and child links/junctions skipped.
Images/text/CUE and nested playlists are ignored; explicitly dropped M3U/M3U8
files use the existing playlist reader. Folder traversal reports unreadable entries
while continuing other selections. Audio preparation is batched in groups of 250.
Direct file selections retain the order provided by the file manager, which may
differ from its visible sort order. Temporary queues are not restored automatically
after app restart. You can save them as M3U playlists and reopen them: existing files outside
the catalog are checked, read and registered as temporary tracks in the new session.
Catalog entries retain their likes; missing or unreadable entries are reported.
Internal dragging/reordering of app rows is separate work.

## Large playlists

M3U playlists and liked tracks appear in checked batches of 250. The spinner and
checked/total count stay visible while subsequent batches load. Rows remain usable;
loading does not start playback. Original M3U order and repeated entries survive.
If a load fails partway through, already loaded tracks remain and the notification
explains that the load is incomplete. Clearing or replacing the Playlist prevents
late batches from overwriting it. An empty or entirely unavailable load keeps the
previous Playlist.

## Load liked tracks

In **Lists/Playlist**, the small heart beside **Save** loads all available liked
tracks from the catalog into the Playlist. Hover over it for **Load liked tracks**.
It replaces the current Playlist without starting new playback. If the current
Playlist track is included, it keeps playing; otherwise Playlist playback stops.
Playback from Lists/Tracks or Lists/Albums continues unchanged.

Missing or unreadable files are skipped and reported. If there are no likes, or
none are available, the existing Playlist stays in place. The loaded Playlist is
a snapshot: click the heart again to include subsequent like changes. You can save
it through the regular **Save** button.

## Verification

`npm test` checks preload conversion, permissions, validation, temporary catalog
handling, saved-playlist round trips through the real worker, fresh-session
registration, mixed catalog/temporary mpv ID resolution, queue preservation/append-and-play,
failures, repeat entries, ordered concurrent appends and stale playback results.

`npm run test:ui` also includes `testMusicDropElectron.cjs`: native disk-backed File
objects are selected through Chromium's file-input interface and dispatched as
file drops through the real sandboxed preload. The test checks player/playlist
behavior, built-in streaming, skip reporting, removal, synthetic File rejection,
and an unchanged in-memory catalog. It uses temporary generated WAV files and a
disposable Electron profile. A manual file-manager drop remains the final OS-level
check, particularly for frameless-window drag surfaces.
