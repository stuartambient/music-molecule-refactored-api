# Equalizer prototype

The main player's equalizer works with the mpv engine. Select mpv in Settings, then open the equalizer with the slider icon beside the regular player's other shortcuts in the Compact toolbar, or between the search box and Gapless on Covers. The tag editor's independent preview is unaffected.

The equalizer starts off. Check **Enable equalizer** to adjust ten octave bands from approximately 31 Hz to 16 kHz, with a separate preamp. Changes apply during playback. Closing the window leaves its current setting active; uncheck **Enable equalizer** to turn it off. The player icon stays highlighted while the equalizer is enabled with mpv, including when its window is closed. Its tooltip shows On or Off. With the built-in engine selected the icon stays unhighlighted; the saved enabled choice is retained for mpv. Reset to flat zeros the bands and preamp while retaining the enabled/bypassed choice.

Type a name and Save to keep a curve. Select it in the preset list to recall it. Reusing a name shows Replace; Delete removes the selected saved preset without changing the working curve. Names are limited to 64 characters and up to 40 presets can be saved. Presets contain the preamp and bands; recalling one retains your enabled/bypassed choice.

The current curve, enabled state and named presets are stored in the existing application preferences under `equalizer`. Other preferences are preserved. These settings survive restart. The window follows the main theme and always-on-top preference. Settings saved with the built-in engine are retained, but only affect playback when mpv is selected.

Positive boosts can cause clipping. Reduce the preamp to leave headroom; the window suggests a starting value based on the largest boost. This is an equalizer, with no automatic normalization or limiter. It does not change tags or audio files.

## Verification

- `node --test scripts/testEqualizer.mjs`: validation, filter ownership, rollback and named preset storage.
- `node --test scripts/testMpvEqualizer.mjs`: real bundled mpv, silent PCM and null audio output at multiple sample rates; live changes, bypass and preserved loaded file/pause state.
- `node scripts/testEqualizerUi.cjs`: controls, preset operations, save failure feedback and initial window fit.
- After `npm run build`, `node scripts/testEqualizerWindow.cjs`: actual sandboxed preload/renderer, restricted IPC, close/reopen, always-on-top and shutdown.
- `node scripts/testMiniPlayer.cjs`: Compact shortcut placement alongside the existing controls.

Manual listening still needs checking: enable/bypass during mpv playback, adjust several bands, save and recall a named preset, change tracks, then restart and confirm the saved curve. Check both regular and Compact players. The automated audio check is silent and does not establish perceived sound quality or absence of audible clicks.
