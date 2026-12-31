# Development tests

Run commands from the project directory containing `package.json`, after `npm ci`.
Use Node 22.18 or newer and the installed Electron dependencies described in the
[setup guide](../README.md). These commands are for developers; installed app users
do not need Node or these tests.

## Commands

| Command                | Coverage                                                                                                                                                                                          | Requirements                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `npm test`             | Routine checks: unit and catalog groups                                                                                                                                                           | Node and installed Electron/native dependencies                |
| `npm run test:unit`    | Playback state, lists, IPC validation, scheduling, streaming, tag/artwork cleanup, paths and in-memory renderer compilation                                                                       | Node and installed dependencies                                |
| `npm run test:catalog` | SQL/search, scan writes/concurrency, metadata refresh, likes, verified tag saves/recovery, startup recovery, schema migrations and cover selection                                                | Electron's Node runtime and its matching SQLite binary         |
| `npm run test:ui`      | Isolated Chromium tests for album controls, cover chooser, genre search, reports, preview controls, mini-player layout, file drops, settings, themes, startup protection, lifecycle and streaming | Working desktop/display session and Electron                   |
| `npm run test:all`     | Routine checks plus UI checks                                                                                                                                                                     | All requirements above; excludes optional audio and mpv groups |
| `npm run test:audio`   | Built-in gapless renderer playback using generated FLAC/MP3 fixtures                                                                                                                              | Electron desktop session and `ffmpeg` on PATH                  |
| `npm run test:mpv`     | Native mpv playback, decoded sample continuity and mpv renderer integration                                                                                                                       | Electron desktop session, mpv and `ffmpeg` on PATH             |
| `npm run test:list`    | Lists every discovered test file and its group without running tests                                                                                                                              | Node only                                                      |

The mpv renderer fixture currently uses `vendor/mpv/windows-x64/mpv.exe` directly.
On Windows, prepare it with `npm run mpv:setup`. The other native mpv fixtures accept
`MPV_EXECUTABLE` in the launching environment, falling back to that same bundled
Windows path. Native Linux playback validation remains deferred; these test commands
do not certify a Linux release. See [mpv notes](mpv-playback-experiment.md) and
[Linux readiness](linux-readiness.txt).

The runner sets `ELECTRON_RUN_AS_NODE=1` only for catalog child processes and removes
it for other child processes. It does not change your terminal environment. Catalog
tests must use Electron's SQLite ABI; do not rebuild SQLite for ordinary Node just
to run this suite. If native loading fails, rerun `npx electron-builder install-app-deps`.

## Results and scope

Tests run sequentially in separate processes to isolate module hooks, simulated
IPC and native handles. Their output appears in the terminal, followed by a count
of passed/failed **test files**, with failed filenames and exit codes. Individual
scripts may also report assertion counts. The runner continues after failures and
returns a nonzero exit code if any file failed. An invalid group returns exit code 2.
Missing prerequisites cause failures rather than silently skipping a requested group;
some individual assertions intentionally skip cases that do not apply to the host OS.

To investigate one failure, use the filename in the summary. Ordinary Node and UI
scripts can be run with `node scripts/<filename>`. For a catalog fixture, PowerShell:

```powershell
$env:ELECTRON_RUN_AS_NODE = '1'
try {
  & ./node_modules/electron/dist/electron.exe scripts/testMetadataSearch.mjs
} finally {
  Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
}
```

The grouped commands use synthetic/in-memory or temporary catalogs, generated audio
and mocked IPC. They do not launch the normal app, read your configured music roots,
or invoke production builds. Tag-write fixtures write their own temporary audio files.
No `out` or `dist` build is required. Tests can create disposable Electron profiles;
some older fixtures can leave temporary directories after a run or interruption.
Screenshot helpers write into those test profiles, away from `out` and `dist`. Benchmark/soak
scripts and optional real-library playback arguments are not included in these groups.

Automated tests do not replace listening checks, trying the actual UI, checking a
packaged release, or testing against representative library sizes. They verify the
specific regression scenarios encoded in the scripts, not every possible failure.
Failure-injection fixtures intentionally log simulated errors even on passing runs;
use the assertion results and final failure summary to judge the outcome.

## Adding tests and automation

The runner discovers `scripts/test*.mjs` and `scripts/test*.cjs`. New `.mjs` files
join the unit group by default; add SQLite/native catalog tests to the explicit
`catalog` set in [runTests.mjs](../scripts/runTests.mjs). New `.cjs` files join the UI
group by default. Keep tests requiring mpv/ffmpeg in their explicit optional groups.
Use temporary fixtures and close native resources; never use personal music files
or the production catalog as test fixtures.

There is currently no hosted CI workflow. The local commands provide a repeatable
entry point for a future CI job. `npm test` is the baseline; `npm run test:all`
requires a desktop-capable runner (a configured virtual display on Linux).
Dependencies and Electron must be installed for the runner's OS and architecture.
Formatting/linting and release packaging remain separate checks; these commands
neither build nor publish an installer/archive.

## Playlist ordering checks

`node --test scripts/testPlaylistOrdering.mjs` checks shuffle and manual order,
M3U round trips, duplicate entries, stale drops, and retaining the current playback
occurrence in the built-in and mpv queue controllers. It uses mocks and no music files.
`node scripts/testPlaylistOrderingRenderer.cjs` checks the shuffle control and drag
handle with virtualized rows, drop markers, keyboard moves and loading guards in
an isolated Electron profile. `node scripts/testPlayerVisualizerShortcut.cjs`
checks Butterchurn's player-button toggle through the real sandboxed preload.

For a listening check, shuffle or drag rows while a Playlist track is playing or
paused. Its position should stay intact; Next should follow the displayed order.
Save as M3U and reopen it to confirm the same order, including duplicate entries.
Playlist's shuffle button toggles between a shuffled order and the previous order.
New tracks remain appended and removed tracks stay removed when restoring. Dragging
a handle turns shuffle off and sets a new manual order. The Playlist page's help explains these controls.

## Album preview and responsive list checks

`node scripts/testListLayouts.cjs` uses silent built-in/mpv controller fixtures to
verify that a finished album preview unloads, clears player metadata and resets
the timeline. It also checks title-bar hit regions with a long expanded album and
Tracks/Playlist details at list widths of 400, 720, 1100 and 1550 pixels in light
and dark themes. `node scripts/testAlbumControls.cjs` covers individual Playlist
add/remove checks, paused previews, completion and album browsing restoration.

For a manual check, finish a Lists/Albums preview with each engine: the player
should empty and the scrubber should return to zero. Add and uncheck a track,
then resize the lists and drag the window using the space after Tags. The reported
intermittent native window-drag issue still needs checking during ordinary use;
the automated test checks that the drag area is present and unobstructed.

Expanded Tracks/Playlist rows now use shared column slots, including blank values,
and a single horizontal scrollbar on each virtualized list. The layout fixture
compares column positions and row heights across populated, sparse, remembered
and temporary entries. `testListMetadata.mjs` verifies the actual Tracks, liked
tracks and M3U queries supply the extra fields without adding large tag payloads
to their normal projections. Existing catalog fixtures use the canonical schema.

## Compact width and liked Playlist

The liked-tracks button remains marked and does not load again while that
Playlist is open, including after sorting/reordering or hiding and showing Lists.
Clear or load a different playlist before requesting a fresh liked-tracks load.
An interrupted progressive load remains retryable.

Explorer Play and Add, and matching file drops, preserve Compact mode and whether Lists is open. Settings → Startup page already offers Compact player.
Compact stays 290 × 350 with or without Lists. Its Lists button now opens a
separate attached window, initially 440 × 500, with independent width/height.
After Compact appears, a 250 ms deferred task prepares Lists while keeping it
hidden. An immediate Show Lists skips that delay; leaving Compact or quitting
cancels pending preparation. The prepared renderer is reused when opened. The Compact Lists icon rotates only
while a requested Lists window is waiting for its renderer, then becomes static
when ready, cancelled or closed. Background preparation does not animate it.
Initial opening and Dock fit the pair using all monitor work areas. While docked,
Lists keeps its chosen side, dimensions and top alignment as Compact moves,
including across monitors and partly off-screen. It does not flip sides, shrink
or clamp vertically during dragging. Dock fits both windows together.
Expanded artwork hides docked Lists temporarily. Detached Lists stays visible
on its chosen monitor, retains its bounds and continues receiving playback updates.
Dragging docked Lists moves Compact along with it, keeping their alignment.
Click Detach before moving Lists independently. Dock to Compact
reattaches it at the starting 440 × 500 size, positioning it beside Compact.
The detached-only Maximize button toggles Restore; docking from maximized restores
the window before attaching it. Detach leaves Lists at its current docked position and size; it does not restore an earlier floating position.
At 600, 960 and 1400 pixels, Tracks/Playlist reveal the same extra fields and shared
horizontal scrolling as full-size Lists. Detached position, size and docking mode stay in the session,
including hide/reopen and full/Compact switches. It hides with Compact. Closing Lists keeps playback running. Its size, tab, search, expanded
albums and browsing position remain in the current session; they are not saved
as preferences. Full-player Lists stays in the main window. Compact and Lists share
the Always on Top setting in docked and detached modes; file dialogs temporarily
lower both windows, then restore their current setting.

The Tracks and Playlist toolbars include the shared Follow playing track toggle to the left of their tabs. Check that Off preserves browsing while tracks change, and On returns to the playing track, for docked and detached Lists.

Rows use compact one-line Artist / Title / Album fields with full text on hover.
The existing mini-player fixture checks toolbar fit and row styling in every
main theme, alongside native slider-drag and artwork checks.

Run `node --test scripts/testCompactLists.mjs` for attachment/lifecycle and IPC
permission checks. After a development build, run
`node scripts/testCompactFollowUi.cjs` to check follow scrolling on Tracks and Playlist in docked and detached modes. Run
`node scripts/testCompactListsUi.cjs` for two isolated Electron renderers:
selection, playback highlight synchronization, progressive Likes loading,
shuffle/restore, keyboard reordering, saved M3U order, independent resizing,
hide/reopen, scroll retention and continued playback across a hidden Tracks page boundary. This fixture
uses synthetic rows, no personal catalog and no audible playback. Manually check
both playback engines, expanded albums, context-menu editing, file dialogs,
monitor-edge movement and minimizing/restoring before merging the prototype.

`node scripts/testTrackSearch.cjs` checks the pinned playing-track search row in regular Lists and Compact docked/detached layouts at 290, 440, 720, 1100 and 1480 pixels, including hover text, menu placement, scrolling and uninterrupted playback.

`node scripts/testCompactModeUi.cjs` checks that regular/Tags navigation hides detached Compact Lists even when navigation omits the Compact flags. Scan refreshes and delayed close notifications must not reopen it or hide regular Lists. Returning to Compact retains the session docking choice and position.

Tag editor preview controls stay pinned beside row numbers even after restoring older column preferences and scrolling horizontally. Renderer theme checks cover visible resize grips in all main palettes and separate editor themes, including a native mouse resize in Theme-2.
