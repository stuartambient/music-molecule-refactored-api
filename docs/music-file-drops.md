# Drag audio files into Music Molecule

Drag one or more audio files from Explorer (or your operating system's file manager):

- Drop onto the player's artwork or blank artwork area. This replaces the current
  Playlist with the accepted files, starts the first track from the beginning,
  and plays the rest in drop order.
- Drop onto **Lists / Playlist** to append the accepted files. Current playback,
  pause state and position are preserved. Repeated tracks are retained.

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

This first version accepts individual audio files, including multiple selected
files, up to 10,000 in one drop. It does not recursively load folders or import
playlist files. Tracks retain the order provided by the file manager, which may
differ from its visible sort order. Temporary queues are not restored automatically
after app restart. You can save them as M3U playlists and reopen them: existing files outside
the catalog are checked, read and registered as temporary tracks in the new session.
Catalog entries retain their likes; missing or unreadable entries are reported.
Internal dragging/reordering of app rows is separate work.

## Verification

`npm test` checks preload conversion, permissions, validation, temporary catalog
handling, saved-playlist round trips through the real worker, fresh-session
registration, mixed catalog/temporary mpv ID resolution, queue replacement/append,
failures, repeat entries, ordered concurrent appends and stale playback results.

`npm run test:ui` also includes `testMusicDropElectron.cjs`: native disk-backed File
objects are selected through Chromium's file-input interface and dispatched as
file drops through the real sandboxed preload. The test checks player/playlist
behavior, built-in streaming, skip reporting, removal, synthetic File rejection,
and an unchanged in-memory catalog. It uses temporary generated WAV files and a
disposable Electron profile. A manual file-manager drop remains the final OS-level
check, particularly for frameless-window drag surfaces.
