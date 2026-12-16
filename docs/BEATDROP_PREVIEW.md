# Embedded BeatDrop proof of concept (Windows)

This is an isolated Electron 37.4.0 experiment. It does not load the Music Molecule application, database, preferences, playlists, playback services or normal visualizer. No Electron upgrade or new npm dependency is required.

Run from the offline-root-scan repository:

```powershell
node scripts/beatdropPreview/build.cjs
node scripts/beatdropPreview/main.cjs
```

The existing portable trial must be at `~/Downloads/BeatDrop-1.5-portable/BeatDrop Music Visualizer v1.5`. Close standalone BeatDrop before running this experiment. The preview temporarily enables Spout output and disables startup shader precaching in that trial's INI, restores its original bytes when it closes, and owns only the BeatDrop process it starts. The supervisor starts its source window hidden and applies cloaking as its windows appear; the visuals continue inside the Electron canvas. Closing the preview stops its receiver and owned backend. Test profiles are temporary OS folders; they contain no music catalog.

Play music in the regular MM app, then inspect the embedded preview. Use Next preset, Fullscreen, Escape to leave fullscreen, resize the window, and close it. The preview uses BeatDrop's Windows playback capture. It can react to other audio on the captured endpoint; An MM-only PCM feed is not wired into this experiment.

## What the bridge does

The native helper receives the selected Spout sender via DirectX 11 and reads a bounded RGBA image, at most 1280 × 720. A length-checked binary pipe sends one frame per request. At most two images may be awaiting display, allowing readback to overlap with drawing. The renderer draws the newest image on its display frame callback and acknowledges all consumed images. Pixel buffers transfer from the isolated preload to the page instead of being cloned through a contextBridge callback. Sandboxing and context isolation remain enabled. There is no unbounded frame queue or coarse main-process pacing timer. This is GPU-to-CPU-to-canvas copying, not a GPU-only shared-texture implementation. Large or high-density fullscreen displays can therefore look softer and use more CPU/memory bandwidth than a native GPU bridge.

The helper is a separate executable, so it does not require rebuilding an Electron addon. C++ Build Tools and a Windows SDK are required to build it. Sources and generated binaries remain under ignored `dist-msix-test/diagnostics/spout-sdk`. The build downloads a pinned revision of the official Spout SDK and retains its license headers. No 1.9 GB BeatDrop bundle is added to MM distribution.

## Checks

```powershell
node scripts/beatdropPreview/main.cjs --smoke-test
node scripts/beatdropPreview/main.cjs --beatdrop-test
```

The first check generates silent moving pixels with a native Spout sender. The second starts actual BeatDrop and requires audible music playing on the captured Windows output endpoint. A still image during silence does not establish a graphics-bridge freeze. Both assert that live pixels reach the Electron canvas, remain in motion, resize, and enter/leave fullscreen. The actual BeatDrop check also cloaks its owned native window. Spout frame counters are recorded when available; this BeatDrop build reports zero, so motion is checked from actual pixels. The short native test measured approximately 21–23 fps at 838 × 441 on this machine. Offscreen screenshots and timing results are written to ignored diagnostics. These short checks establish feasibility; they do not establish long-session stability, production performance, packaging, or preset fidelity.

Sources: [Spout SDK, BSD 2-Clause-style license](https://github.com/leadedge/Spout2/tree/2bd42d21cd1825b2fd61224d914c555e59545ab5/SPOUTSDK), [BeatDrop](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer). Preset/media redistribution rights require separate review before choosing a release bundle.

The preset panel selects named presets from the installed collection. Next chooses a different random named preset from that collection. The preview is available from the MM Visualizer menu after the optional pack is installed; it can also be run directly for development checks. The supervisor installs a window hook before starting its owned engine, cloaking its windows as they are created. Native tests confirm startup windows remain hidden or are cloaked; user testing is still needed for any visible startup flash on different systems. Long-session stability and optimized GPU transfer are outside this proof.

The bottom Display selector offers Fit (whole image, preserved proportions), Fill (preserved proportions with edge cropping), and Stretch (fills the window without cropping, changing proportions). It affects presentation only, including fullscreen, and is not stored in MM preferences.

Current track text appears at the bottom center with the existing visualizer styling. A Windows local named pipe carries only title, performer and playback status from the dev app’s existing tray snapshots. Packaged builds do not enable this publisher. No waveform, file path, catalog contents or remote playback commands cross this metadata connection. It reconnects when the preview opens, and clears the overlay when MM closes. Restart the worktree dev app and preview after first adding this connection.

## Performance pass

The first benchmark found about 1.1 ms for native readback and 2.3 ms for IPC plus canvas work at the small synthetic source size, but roughly 45 ms between delivered frames. The main timer was imposing most of that delay. Display-synchronized pacing, transferable preload buffers, and a bounded two-image handoff improve throughput without upgrading Electron or changing playback.

Short local measurements with the old preview still open:

| Feed                               |           Old bridge | Improved bridge |
| ---------------------------------- | -------------------: | --------------: |
| 1280 × 720 synthetic source        |               22 fps |          56 fps |
| Existing 838 × 441 BeatDrop source | previously 21–23 fps |          60 fps |

These are local presentation-throughput measurements, not guarantees for all GPUs, display refresh rates or presets. The bridge still performs GPU readback and a main-to-renderer IPC copy. It is not a GPU-only texture bridge, and larger output resolutions remain capped at 1280 × 720. Native feed pixel uniqueness statistics from corner samples are not a count of unique whole rendered frames.

Benchmarks use an offscreen window, their own silent sender by default, and never launch or close a separate BeatDrop instance when `--attach-beatdrop` is supplied:

```powershell
node scripts/beatdropPreview/build.cjs --performance-binary
node scripts/beatdropPreview/benchmark.cjs --vsync --high-rate --pipeline
node scripts/beatdropPreview/benchmark.cjs --vsync --pipeline --attach-beatdrop
```

The performance binary is separate from the live receiver, so benchmarking does not replace a running executable. Diagnostics preserve stage timings and observed queue bounds. Restart only the preview to pick up the new main/preload/frame handling; Ctrl+R alone does not update those components.

## Named presets and automatic cycling

The bottom Presets button opens a searchable panel for the installed collection (35 presets in the current curated private test pack: ten clocks and 25 Milksplat ports). Search matches words in preset or author names and collection names. At most 200 results are rendered at once; narrowing the search reaches the rest. Choose a row and Load preset, double-click it, or press Enter. The selected name remains visible in the panel as automatic changes occur.

Auto starts off. When enabled, it defaults to 30 seconds of MM playback, supports 5–600 seconds, and retains its elapsed playback time while paused. Turning Auto off holds the selected preset. Manual selection resets the interval. These settings last for the preview session.

The engine is locked against its own independent automatic changes. Both small preset slots in the owned temporary profile receive the selected file before BeatDrop 1.5's sequential softcut command. This avoids a one-preset lag when the engine's A/B cursor differs after startup or restart; original preset files are never edited. The native transition duration is 2.5 seconds. This depends on the tested BeatDrop 1.5 window-command IDs; a different backend version needs revalidation. The installed resource/texture directory remains available to the engine. Copied files are removed after its process closes, and its INI is restored to its original bytes.

Native red/blue fixtures caught a BGRA/RGBA mismatch in the original prototype. The receiver now converts BGRA senders appropriately; RGBA senders remain unchanged. The fixture check verifies displayed red and blue, not only labels.

```powershell
node --test scripts/testBeatdropPresets.mjs
node scripts/beatdropPreview/main.cjs --preset-test
```

The native check requires audible MM playback and verifies named selection, transitions, Auto off, timed cycling and pause hold. It uses temporary test presets and closes its own engine afterward.

## Lifecycle and recovery

The preview uses one instance per Windows session. Opening it again brings the existing preview forward. A native supervisor starts only its owned BeatDrop process in a kill-on-close Windows Job Object. Losing Electron closes the supervisor input pipe: it requests engine shutdown, terminates the owned job after a grace period if needed, and restores the original portable INI bytes. Startup waits for a previous supervisor to finish restoration. The original INI backup also remains in the preview's temporary profile, including after an abnormal exit. This is still a preview, not the distributable installation layout.

Minimizing suspends image requests and the automatic preset clock. Restore resumes fresh images; old frame acknowledgements cannot release credits for the current stream. The native engine remains running, so this does not promise to eliminate GPU use while minimized. Fit/fullscreen, track metadata and automatic-cycling settings survive an engine restart in the same preview window.

Restart in the header restarts the engine and receiver without changing MM playback. It returns to the known starting preset rather than reloading a potentially crashing preset. There is no automatic restart loop. Engine exits and receiver failures display a recovery message. Fifteen consecutive failed window-response checks warn of an unresponsive engine; a heavy shader compilation can also cause this warning, so recovery remains a user action. Still pixels during paused/silent audio do not count as a freeze. The renderer shell gets one reload if its process exits; another failure closes the preview cleanly.

Focused checks (the first two use silent synthetic fixtures, the third starts actual BeatDrop):

```powershell
node --test scripts/testBeatdropGuard.mjs scripts/testBeatdropPresets.mjs scripts/testBeatdropPreviewMetadata.mjs
node scripts/beatdropPreview/main.cjs --lifecycle-test --skip-fullscreen-test
node scripts/beatdropPreview/main.cjs --engine-lifecycle-test --skip-fullscreen-test
```

These cover clean close, lost parent input, unexpected engine exit, a deliberately hung engine, startup cloaking, exact INI restoration, minimize/restore, paused cycling and manual restart. The native guard suite requires the built Windows receiver executable. It is an opt-in native suite, separate from the ordinary repository tests. Long-session and real-GPU recovery still need user testing.

## Opening from MM

**Hamburger → Visualizer → Butterchurn…** opens the included Butterchurn visualizer. **Install BeatDrop pack…** selects a `.mmvisualizer` archive, verifies it, shows installation progress and enables **BeatDrop…** after success. Use BeatDrop to open or refocus the native visualizer. Closing it leaves MM playback running; quitting MM waits for owned helpers to close.

The base app carries only the small preview UI. Engine, receiver, x64 DLLs, presets and textures are optional add-on content. Dev checkouts use a per-checkout `development-visualizers` directory under Electron userData. Packaged builds use `<MM data>/visualizers/beatdrop`, preserving isolated test/MSIX profiles. No administrator installation is needed.

The installer accepts only archive SHA256 values compiled into `beatdropPacks.json`, validates archive paths, rejects links/duplicate paths, checks native binary hashes, and promotes a complete installation through an atomic pointer update. A failed or cancelled replacement preserves the previous pack. It checks installed native hashes before launch. Reinstalling an intact current pack avoids another copy. Retained prior versions are not silently removed.

The bundled extraction script is copied from ASAR into an owned staging file for Windows PowerShell, then removed. Extraction does not execute code from the archive. Installation stops only the BeatDrop preview; ordinary music playback continues. The native engine still runs in its supervised job when explicitly opened.

## Private packaged compatibility test

`npm run build:beatdrop:test` creates the base application and a separate private archive under **dist-test/beatdrop-addons**. The base application is **dist-test/beatdrop/win-unpacked**, with its own launcher **dist-test/beatdrop/Start BeatDrop Test.cmd**. The window is marked **BEATDROP TEST** and all catalog, preferences, playlists and backups live under **%LOCALAPPDATA%/Music Molecule BeatDrop Test**. No existing catalog is copied. Existing production, ordinary test and MSIX test profiles are separate. Nothing is installed or published, and production `dist` is not used.

The separate private add-on contains 35 selectable presets: ten original BeatDrop clocks (BSD-3-Clause) and 25 Milksplat HLSL ports (MIT chosen for originals and adaptations). No external texture pool or unreviewed startup presets are bundled. The archive is approximately 12.2 MiB. Full preset credits, license texts and recorded maintainer grants are included. Five licensed Milksplat candidates are excluded after native compatibility stalls; see [runtime selection and test notes](licensing/BEATDROP_CURATED_RUNTIME_TEST.md). The former full private collection remains only as a local rollback artifact. This remains a private test package while FFmpeg, DirectX and Microsoft runtime release review is unfinished.

The build compiles the native helper with its Common Controls manifest embedded. It prepares app-local x64 CRT DLLs by extracting a pinned, Microsoft-signed Visual C++ redistributable, without executing/installing it. The tested archive SHA256 is `7aca0477c32519e54d888102ecf02495c8c05f83d61858a73bf75958ddc29835` (14.52.37025). If Microsoft's latest-download link changes, the build stops for a deliberate version/hash review. The first build needs network access and the existing Microsoft C++ Build Tools/Windows SDK. The downloaded BeatDrop trial must already exist, or set `MUSIC_MOLECULE_BEATDROP_SOURCE` to its extracted folder.

All build configurations now use `packagedEntry.js`. Its auxiliary `--beatdrop-preview` route loads the bundled preview before normal MM code, keeping catalogs, scans and playback initialization out of the auxiliary process. Ordinary production/MSIX build checks inspect the application chunks as well as the bootstrap, preserving their compiled test-profile assertions. JavaScript chunks stay beside the main entry so relative renderer, preload and worker paths remain valid.

Installed add-on resources remain read-only. Each visualizer session copies the small executable, clean configuration and CRT files into the test profile; NTFS junctions reference installed presets/textures/DLL resources, while shader caches and temporary preset slots remain writable in the session. No administrator or symbolic-link developer mode is needed for these Windows directory junctions. Retained session folders may contain config/cache data, but never a music catalog in the auxiliary process. Packaged metadata uses a profile-specific local pipe so separate installations do not mix track text.

```powershell
npm run build:beatdrop:test
node scripts/beatdropPreview/testPackage.cjs
```

The packaged check opens the actual menu, validates the isolated catalog, starts and closes its owned engine, then verifies shared frames, all 35 selectable presets, title/performer metadata, Restart, clean shutdown and unchanged installed INI bytes. It requests no scan, tag write or audio playback. Its temporary junctions are explicitly unlinked before removing its owned test directory. This is a local Windows test, not a clean-machine or MSIX certification result.

## Optional add-on test flow

1. Build with `npm run build:beatdrop:test`. The build records the known archive digest before compiling the base app. `npm run build:beatdrop:addon` can build just the archive from prepared assets; rebuild the app afterward if its recognized checksum changes.
2. Launch `dist-test/beatdrop/Start BeatDrop Test.cmd`. Butterchurn is available immediately. Neither Flow/Nebula nor the native BeatDrop asset collection is present in the base app.
3. Choose **Visualizer → Install BeatDrop pack…** and select `dist-test/beatdrop-addons/BeatDrop-1.5-curated-35-private.mmvisualizer`. Do not unpack it manually. Confirm, wait for verification/extraction, then open **BeatDrop…**.
4. Public distribution remains pending the separate native dependency review. Selected preset license evidence is included; this does not clear the older full collection. No add-on download website or public update feed is configured.

`node --test scripts/testBeatdropPackStore.mjs` covers trusted checksums, binary integrity, interrupted/rejected replacements and actual Windows ZIP path validation. `node scripts/beatdropPreview/testPackage.cjs` exercises installation through the actual packaged menu, metadata, native frames, restart and shutdown. It restores any pre-existing installation pointer and removes the installation it creates, leaving the manual installation flow available for testing. `node scripts/testMilkdropRenderer.cjs` checks the 80 included Butterchurn presets.


Source-mode add-on regression check: set `MM_TEST_BUNDLE` to an installed pack's `engine` directory, then run `node scripts/beatdropPreview/testMenu.cjs`. This exercises the dev entry with an installed native engine. Metadata code is selected by `app.isPackaged`; an installed engine does not imply that the preview JavaScript is packaged.

Player pause now holds the displayed BeatDrop image and stops requesting shared frames; resume restarts live presentation. Preset Auto also holds its elapsed playback time. A paused open/restart receives one initial image, and minimizing/restoring preserves the held image. The native BeatDrop process stays running, so this does not suspend its internal render clock or guarantee lower GPU use.
