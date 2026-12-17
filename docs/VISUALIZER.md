# Music visualizers

Open **hamburger → Visualizer → Butterchurn…** while playing music. Butterchurn is the included visualizer. Flow, Nebula and Three.js are excluded from the app; the old experiment sources are retained under `experiments/visualizer` for reference only.

The visualizer opens in its own resizable window. Fullscreen toggles fullscreen and Escape leaves it. Intensity affects the visuals, not sound. Closing or minimizing stops analysis; reopening resumes it without restarting playback. Controls are session-only. If WebGL is unavailable or lost, an explanation and Retry are shown; no different visualizer is substituted.

**Visualizer → Install BeatDrop pack…** installs the optional Windows native visualizer from a recognized `.mmvisualizer` archive. Until installation succeeds, **BeatDrop…** is disabled. See [BeatDrop packaging and testing](BEATDROP_PREVIEW.md). The base download does not contain its native engine, presets or textures.

The built-in streaming engine analyzes its existing output; buffered gapless playback taps the existing gain node. Neither opens a microphone, another music file or a second audible player. Analysis releases its own capture/context on close. Main-player playback, including Compact, is supported; tag-editor audition audio is separate.

Manual checks: use mpv and built-in playback, pause/resume, seek, automatic next track, change output, close/reopen, fullscreen/Escape and minimize/restore.

## Butterchurn prototype

Butterchurn uses the stable Butterchurn 2.6.7 WebGL engine. It supports mpv and the built-in playback engine, including built-in buffered gapless. It does not synthesize waveforms from the RMS meter, switch engines or capture system audio.

The existing analyser sends 1024 unsigned mono samples resampled to 44.1 kHz, with a bounded analyser window for higher output rates. Both visualizer channels receive this actual mono snapshot for now. Butterchurn performs its own spectral analysis. Built-in playback adds no microphone, audible output or second file decoder.

Eighty credited presets are included from the MIT-licensed butterchurn-presets 2.4.7 collection. Their equations are precompiled into static functions in milkdropPresets.mjs; runtime evaluation and arbitrary imported presets are disabled by the unchanged script CSP. Built-in data-image textures are permitted. The source collection is not a runtime dependency. Original names, source hashes and the full license are retained in the module. Source: https://github.com/jberg/butterchurn-presets

Select a preset or use Next. Auto blends to the next preset after 45 seconds of playback; pausing freezes that clock. Reduced-motion mode disables automatic changes. Intensity adjusts only the visualizer's waveform gain, not playback volume. Controls last only for this window/session.

Additional checks: `node --test scripts/testVisualizerWaveform.mjs` covers high-rate waveform resampling, byte payload validation and precompiled presets. `node scripts/testMilkdropRenderer.cjs` verifies all 80 presets under the production CSP, transitions, acknowledged pause/resume, preset controls, pause/resume and the mpv notice. `node --test scripts/testMilkdropPlayback.mjs` covers automatic preset timing and the absence of an extra audio output.

## mpv waveform feed

The stock bundled mpv has no supported raw-PCM tap through its JSON control interface. Butterchurn therefore uses an independent, read-only analysis decoder built from the same bundled mpv executable. This is a source-file analysis feed, not a tap of the audible player's DSP or hardware output. It opens the current file again while Butterchurn is selected. No custom mpv build or separate FFmpeg installation is needed by users.

The primary mpv process retains its selected device, output rate, volume, gapless mode and queue. The analysis process has only `ao=pcm` enabled: its 44.1 kHz mono PCM goes to a private named pipe on Windows (stdout on Unix), never a sound device or an audio file. Its only disk output is an owned temporary compatibility script, removed on cleanup. Real 1024-sample windows are selected using the primary player's position. The PCM cache is capped at three seconds (264,600 bytes), with stream backpressure so the helper cannot decode an entire album into memory. This cap is for the PCM cache, not total process memory.

A helper is created only while the visible Butterchurn window needs mpv audio. Closing/minimizing the window, switching to BeatDrop, stopping playback or quitting tears it down. Pause freezes visuals and releases the analysis helper and its file handle; resume starts fresh analysis at the held playback position. Seeks and automatic track changes resynchronize to the current source and discard obsolete data. Failed analysis is reported without stopping primary playback or continuously restarting the same failed file; reopening allows a retry. The extra process adds CPU, memory and source-file reads, and visual synchronization is approximate rather than a sample-perfect output tap.

Checks: `node --test scripts/testMpvPcmAnalysis.mjs` exercises bounded backpressure, startup cancellation, cleanup and failure isolation. `node scripts/testMpvVisualizer.mjs` uses generated audio and silent native output to verify actual waveform frequency, pause/resume, seeks, automatic track changes, high-rate WAV plus FLAC/MP3/Ogg/Opus/M4A, and preservation of the primary process/output/volume. It also verifies that no decoded audio is written to disk and analysis children exit. It belongs to the optional mpv test suite. Windows native behavior has been tested; Unix pipe handling currently has a mocked lifecycle test.

After a pause of at least one minute, mpv resume checks for position advancement. If native playback reports unpaused but remains stationary (without seeking or waiting for cache), one recovery reopens the same audio output and seeks to the held position. New pause, seek, stop and track changes invalidate pending recovery. A second failed progress check reports an error through the existing playback Retry flow. This is a defensive measure; the original reported 30-minute stall was not captured while stuck. Automated elapsed-time tests do not reproduce a physical device idle timeout.

Preset controls are collapsed by default behind the bottom Presets button. Open it to select among 79 credited presets from the MIT-declared collection, advance manually or toggle automatic transitions. Escape closes the panel. The last displayed preset is saved by name in preferences and restored when the visualizer is reopened or the app restarts. A removed or unknown preset falls back to the default. Auto starts off.

Track text is pushed immediately when the main renderer changes tracks. For mpv, native service track events also publish metadata directly, independently of renderer sampling timers; late frames for a previous track cannot overwrite it. Current-track tag updates still take precedence over cached queue metadata. Long-pause checks read the exact native held position before unpausing and write diagnostic results to the application log.

Routine waveform preparation during Butterchurn track changes is silent; only actual audio-analysis failures display the analysis notice.

## Switching visualizers

Choose Butterchurn or BeatDrop from the main Visualizer menu. One switch controller serializes selection and waits for the outgoing window/analysis/native helpers to close before opening the replacement. Selecting the current mode focuses its existing window. Rapid queued selections settle on the latest choice. A failed replacement attempts to reopen the previous mode.

The replacement carries the normal window position/size and maximized/fullscreen state, including the maximized state to restore after leaving fullscreen. This state is in memory only. The two renderers still use separate OS windows; a temporary window holds a bounded snapshot of the outgoing image with a small switching label until the new renderer acknowledges its first frame. There is no simultaneous live rendering or audio crossfade. A minimized window or unavailable screenshot skips the image handoff; geometry transfer still works. Per-mode preset/control sessions restart when their window is recreated.

Checks: `node --test scripts/testVisualizerSwitch.mjs scripts/testBeatdropLauncher.mjs`, `node scripts/beatdropPreview/testSwitch.cjs`, and `node scripts/beatdropPreview/testPackage.cjs`. Native checks open only their own windows and do not request music playback or scans.

Both visualizers start each newly opened window with automatic preset cycling off. Users can enable Auto for that window; manual preset selection remains available.

Licensing inventory: [component evidence and release gaps](licensing/VISUALIZER_LICENSE_INVENTORY.md). The full private BeatDrop pack remains pending public redistribution review.

The Butterchurn preset panel closes when clicking outside it or pressing Escape inside it. Clicking its controls keeps the panel open.

## Preset selection and regeneration

The current selection contains 79 presets, including eight spectrum/waveform styles. Cloud Journey, Confetti and Rovastar - Halcyon Dreams 3 were removed. Auto still starts off. The added presets use generated engine textures rather than extra image files.

The selected names are in `scripts/butterchurnPresets.json`. `docs/licensing/butterchurn-preset-selection.json` records the exact source paths and SHA256 values. Both reference the same MIT-declared butterchurn-presets 2.4.7 archive used previously. This records source evidence, not blanket permission for unrelated preset packs.

Regenerate with `node scripts/buildButterchurnPresets.cjs "C:/path/to/butterchurn-presets-2.4.7.tgz"`. With no argument it reads the existing ignored diagnostics archive. The script verifies its pinned SHA256, reads selected archive entries without extracting files, syntax-checks equations without executing them, and writes static JavaScript with the full license notice. Normal application builds use the generated checked-in module; they do not download or execute imported presets. Renderer CSP stays unchanged.

Run `node --test scripts/testVisualizerWaveform.mjs scripts/testMilkdropPlayback.mjs` and `node scripts/testMilkdropRenderer.cjs` after changing the selection. The renderer check verifies every preset after a full transition, shader linking, pause/resume, Auto off, panel dismissal and compact-window bounds. Generated test screenshots stay in the ignored diagnostics folder. The earlier licensing inventory remains a dated snapshot; use the current selection manifest for the expanded preset list.

## Distributed notices

The Butterchurn license texts, selected preset credits and relevant dependency notices are generated before packaging and shipped in `resources/licenses/butterchurn`. See [notice implementation and evidence](licensing/BUTTERCHURN_NOTICES.md). The math-helper package declares MIT but lacks a standalone upstream copyright notice; that qualification is retained in the shipped attribution.

## MSIX visualizers

The MSIX test channel compiles `__MUSIC_MOLECULE_BEATDROP_ENABLED__` as false. Its menu contains Butterchurn only; the BeatDrop launch and install entries are omitted, its auxiliary startup flag is rejected, and the preview helper resources are excluded. Dev and private build configurations keep BeatDrop available. The native BeatDrop pack remains a separate private test asset pending licensing review.

The 80-preset Butterchurn selection includes `drasla - simplespectrogram 3`, `idiot - Spectrum`, `ORB - Mega Spectrum`, `Eo.S. + Phat - spectrum bubble field`, `Phat + Eo.S. - Swim_waveform_mix`, and three original `_Mig_Oscilloscope` presets. Their original names and credits are retained. The eight names are recorded as `frequencyPresets` in the build selection; not every frequency-related effect is a scrolling spectrogram.
