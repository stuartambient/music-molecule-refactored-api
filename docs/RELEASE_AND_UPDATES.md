# Release and update status

Reviewed 17 December 2026 for the MSIX Test 1.0.35.0 release.

## Update channels

Microsoft Store MSIX is the current target. Store delivery supplies package updates; a separate Electron self-updater is not needed for that channel. The project contains electron-updater as a dependency, but no update check/feed is wired into the app. No public update endpoint or download is configured.

Direct-download distribution remains undecided. A plain unpacked ZIP has no automatic updates. An MSIX distributed outside the Store needs a configured App Installer update source for automatic updates; publishing a standalone MSIX alone does not configure that. A portable-download notification feed would be a separate implementation after a release location is chosen.

References: [Microsoft distribution guide](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app), [App Installer overview](https://learn.microsoft.com/en-us/windows/msix/app-installer/app-installer-file-overview).

## Current MSIX testing round

MSIX Test 1.0.35.0 packages the changes tested in the development worktree. The local certification-kit run completed with 22 passes, one optional failure and one DPI-inspection warning; see [the reviewed report](certification/msix-test-1.0.35.0.md). Version 1.0.35.0 adds Explorer Open With registrations, direct multi-file Play and Add to playlist commands and cold/warm file activation. The same commands now include recursive playback/addition from selected folders; see [Explorer behavior and manual checks](EXPLORER_OPEN.md).

This round includes explicit tray popup Show/Hide without hover activation, consistent popup placement, owned native file dialogs that temporarily suspend app topmost flags, and theme-aware paused-preview buttons in the tag editor. Butterchurn now remembers the last displayed preset by name; the black-rendering Rovastar - Halcyon Dreams 3 preset was removed, leaving 79. Earlier window-stacking, Tracks search and Butterchurn changes are also included. Native BeatDrop remains disabled/excluded in MSIX. Package identity and signing are still local-test values, not Store submission credentials. See [MSIX testing](MSIX_TESTING.md).

After updating the existing test installation:

1. Confirm the version and that catalog roots, counts, settings and playlists survived the upgrade.
2. Test main/compact always-on-top, tag/editor/cover-search stacking, startup, and image Open/Save dialogs. Cancelling a dialog should return to its requesting window and restore the saved topmost policy.
3. Test Tracks search while playing, then playlist loading, pause/resume, tray controls and reopen.
4. Test manual/scheduled scans, Catalog Report and tag saving on copied music. Pause an editor preview in inherited and separate editor themes; its row and top control should stay highlighted until resumed, stopped, completed or replaced.
5. Test Butterchurn opening, preset selection, player pause/resume, fullscreen, switching tracks and closing. Confirm BeatDrop is absent from the MSIX menu.

The first Windows App Certification Kit run is complete; resolve or validate its documented findings before the final Store package. The submission package still needs actual Partner Center identity/publisher information, listing assets, release/support/privacy information, and final third-party notices. Local install success is not Store certification.

## Website

Use no more than three visualizer examples, showing different visual styles. Prefer Butterchurn for the initial Store page because it is the included visualizer. Keep the existing application-view gallery. The local website format FAQ now describes experimental M4A/Ogg/Opus/APE tag editing and read-only WAV; update wording distinguishes Store updates from undecided direct downloads. The site is published at https://stuartambient.github.io/musicapp-intro/ with downloads marked coming soon. Later local tray-copy changes remain drafts until published.

## Explorer and player refinements

Explorer Play preserves the existing queue, appends selected files or folders and plays the first newly added track. It keeps Lists open or closed as before, selecting Playlist when visible.

Explorer Add preserves playing or paused tracks. With an empty/stopped player it starts the new selection, retaining older queue entries. Full-player Add preserves Lists visibility; Compact Add keeps its panel open or closed as it was. Player drops now follow Explorer Play; Playlist drops follow Explorer Add. Both accept files and folders through the same recursive discovery and playlist loader.

Player tooltips cover full, Compact and expanded artwork views. The home-shaped Lists toggle is labeled Show Lists / Hide Lists; transport, like, shuffle, volume and position controls have descriptive tooltips.

These changes share the same source in the worktree and MSIX Test 1.0.35.0. Explorer menu registration is MSIX-specific. The installed MSIX is retained during the development merge; production output is unchanged.

Verification includes 45 focused Explorer/drop/folder/IPC checks and the sandboxed Electron drop test, including native directory File objects, nested audio, idle Compact playback with the panel closed, and subsequent append-and-play without losing the queue.

Album cover discovery and the local album-cover chooser accept AVIF images, including uppercase extensions. Existing top-level selection, ambiguity and missing-cover refresh rules are unchanged.

Explorer commands and both drop zones preserve whether Lists/Playlist is open or closed. Queue handling, idle Add auto-play, Play selection and Compact-mode behavior remain otherwise unchanged.

Player + Lists paints an opaque black background beneath the fixed-height player when the window is stretched vertically, avoiding exposure of the transparent native surface on focus changes. Player dimensions are unchanged.

The Windows 11 retest with kit 10.0.28000.3231 also completed with 22 PASS, one optional failure and the same DPI inspection infrastructure error. See [current-kit retest](certification/msix-test-1.0.35.0-windows11.md). The DPI warning remains open; no app/package changes were made during this review.

## Store identity and first candidate

Partner Center identity is assigned. The separate Store submission candidate 1.0.0.0 builds under dist-msix-store with normal app/Explorer names and separate Store data. See [Store build and validation](MSIX_STORE.md). It is unsigned for upload, has not been installed or submitted, and still needs listing and final release checks. Existing production and MSIX Test packages are preserved.

## Startup and contextual help

Settings now provides a saved startup-page choice. Automatic offers root-folder setup or direct Player/Playlist playback for an empty catalog; otherwise it opens Covers. Explicit choices take effect on the next launch, with Explorer activation taking priority.

Question-mark buttons explain the active main page/list, tag editors and cover search. Menu help explains each hamburger command. Root-folder guidance describes direct subfolders as albums, and Playback settings visibly explain mpv format support.

Validation: 66 focused startup, IPC, preference, Explorer/drop, path and Store-packaging checks passed, plus isolated Electron help and Settings UI checks in light/dark themes. This source merge does not rebuild or install MSIX or replace the previously uploaded Store candidate.

## Combined catalog update

The hamburger menu now provides one Update folders and files command. Manual and scheduled updates share a folders-first, files-second sequence; repeat requests join an active sequence. Existing progress and per-phase results remain. A folder-phase error is reported and the file phase still runs. Worker discovery, metadata comparison and catalog writes are unchanged. The previously built Store candidate must be rebuilt after this change is merged and tested.

The combined update ends with one summary showing Albums added/removed and Tracks added/removed together, retaining errors and skipped-root information for either phase.

Intermediate folder/file completion notifications are suppressed during a combined update. Only progress is shown until both phases finish, then the combined summary is displayed. Phase errors remain in that final summary.

## Responsive startup catalog checks

Normal startup and the recheck after recovery now run full integrity checking, schema validation/migrations (including safety snapshots), and the existing quick health check in a worker. The main process waits for the worker to exit before opening its application connection and registering connection-local search. Startup failures still open recovery; unsupported newer schemas remain blocked from repair. Worker launch failures, crashes, malformed results and unsuccessful exits fail closed. Repair and backup-restore actions retain their established implementation.

Validation used disposable catalogs: fresh initialization, legacy data/likes and safety snapshots, damaged-catalog rejection, newer-schema protection, recovery and backup rollback. An intentionally slowed worker left the main event loop responsive. The Electron-compiled worker also passed a fresh-catalog smoke check. This changes where startup work runs, not how long the catalog checks themselves take. Test by fully quitting the worktree app and running npm run dev again. Existing production, installed MSIX Test and Store candidate packages are unchanged.

Compact track information now places volume above the elapsed/duration labels and time scrubber, with Lists open or closed.

## Explorer folder command filtering

Play/Add commands are hidden for folders confirmed to contain no supported audio, including MKV-only, empty and playlist-only folders. Nested audio remains supported. A bounded background presence check returns a definite menu state, avoiding disabled audio-folder commands; inconclusive slow/large/unreadable folders retain activation. Play tooltip now matches its existing append-and-play behavior.

Validated by native Test/Store command harnesses, the installed packaged command fast-state query, and user testing of MSIX Test 1.0.40.0. Test package SHA-256: c74032d34cbe9e446e4efe0eb312b9a2820046af7efc5b1b66e1d16a6c58b435. This merge does not rebuild production or the Store submission package.

## Player-only Butterchurn shortcut

The regular player-only view has a waveform icon directly after Compact in its secondary controls, with an Open Butterchurn visualizer tooltip. It invokes the existing coordinated Butterchurn open/restore path without changing playback or playlist state. The shortcut is omitted from Player + Lists, Compact and Covers. Launch failures have a dismissible themed message. Both development and MSIX use the same source.

Validation: 40 IPC/visualizer-switch/renderer checks passed; an isolated sandboxed Electron UI test covered icon order, all seven main themes, the 300px action row, real preload IPC, reopen without duplicate windows, player-only visibility and launch-error handling.
