# Equalizer prototype

The main player's equalizer works with the mpv engine. Select mpv in Settings, then open the equalizer with the slider icon beside the regular player's other shortcuts, in the Compact toolbar, or between the search box and Gapless on Covers. Click the icon again to close its controls. In the regular player, EQ uses a separate fixed companion window attached below the player. It matches the player's width, follows movement, and hides/restores with the main window; it cannot be dragged independently or detached. Opening it does not resize Player + Lists or add empty space under Lists. In Compact, EQ remains inside the expanded Compact window beneath the player. Both keep the playback controls available. It has no detach control. Covers continues to use a separate small window, toggled by its icon. The tag editor's independent preview is unaffected.

The equalizer starts off. Check **Enable equalizer** to adjust ten octave bands from approximately 31 Hz to 16 kHz, with a separate preamp. Changes apply during playback. Closing the window leaves its current setting active; uncheck **Enable equalizer** to turn it off. The player icon stays highlighted while the equalizer is enabled with mpv, including when its window is closed. Its tooltip shows On or Off. With the built-in engine selected the icon stays unhighlighted; the saved enabled choice is retained for mpv. Reset to flat zeros the bands and preamp while retaining the enabled/bypassed choice.

In the embedded panel, choose **Save…** to reveal the preset naming controls; **Back** returns to the sliders. Type a name and Save to keep a curve. Select it in the preset list to recall it. Reusing a name shows Replace; Delete removes the selected saved preset without changing the working curve. Names are limited to 64 characters and up to 40 presets can be saved. Presets contain the preamp and bands; recalling one retains your enabled/bypassed choice.

The current curve, enabled state and named presets are stored in the existing application preferences under `equalizer`. Other preferences are preserved. These settings survive restart. The window follows the main theme and always-on-top preference. Settings saved with the built-in engine are retained, but only affect playback when mpv is selected.

Positive boosts can cause clipping. Reduce the preamp to leave headroom; the window suggests a starting value based on the largest boost. This is an equalizer, with no automatic normalization or limiter. It does not change tags or audio files.

## Verification

- `node --test scripts/testEqualizer.mjs`: validation, filter ownership, rollback and named preset storage.
- `node --test scripts/testMpvEqualizer.mjs`: real bundled mpv, silent PCM and null audio output at multiple sample rates; live changes, bypass and preserved loaded file/pause state.
- `node scripts/testEqualizerUi.cjs`: controls, preset operations, save failure feedback and initial window fit.
- After `npm run build`, `node scripts/testEqualizerWindow.cjs`: actual sandboxed preload/renderer, restricted IPC, close/reopen, always-on-top and shutdown.
- `node scripts/testMiniPlayer.cjs`: Compact shortcut placement alongside the existing controls.

Manual listening still needs checking: enable/bypass during mpv playback, adjust several bands, save and recall a named preset, change tracks, then restart and confirm the saved curve. Check both regular and Compact players. The automated audio check is silent and does not establish perceived sound quality or absence of audible clicks.

The embedded panel's open/closed choice lasts only for the current session and does not change its enabled state. Closing or changing views preserves the most recent slider adjustment, including one still waiting for its short save delay.

- `node scripts/testEmbeddedEqualizer.cjs`: embedded layout, presets, pending edits on close, actual App mode changes, and native Compact bounds; screenshots are saved in the Windows temporary directory.

- `node scripts/testAttachedEqualizerWindow.cjs`: real native attached EQ, fixed width, unchanged main/Lists bounds, movement, hide/restore, pin/theme, close preserves effect, and cancellation during initial load.
