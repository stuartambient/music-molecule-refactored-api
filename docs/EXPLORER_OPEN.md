# Opening music from Explorer

MSIX Test 1.0.20.0 registers two native packaged Explorer commands: **Play with Music Molecule MSIX Test** and **Add to Music Molecule MSIX Test playlist**. Play replaces the queue and starts playback in the full player. Add appends in selection order without changing playback, position or the current view. Both target the supported extensions explicitly, independently of the default player. This command is MSIX-specific; the unpacked build does not install a shell extension.

Installed MSIX packages advertise Music Molecule in Open With for MP3, FLAC, WAV, Ogg/OGA, Opus, M4A, AAC, APE, DSF and M3U/M3U8. The installer build declares the same file types. An unpacked directory alone does not register associations. The app does not set Windows UserChoice defaults; the listener chooses their default player in Windows.

Opening one or more audio files replaces Lists/Playlist and starts its first available track in the full player-only view. Lists remain available from the navigation bar. Opening a playlist uses the existing M3U reader, preserving entry order and duplicates. A normal Start-menu launch still opens the normal initial page. Playback uses the selected engine; broader codec support still requires mpv where the built-in engine cannot play a format.

Already-running instances restore from the tray/compact view and receive the request. Requests arriving before the main renderer is initialized wait for readiness. The single-instance lock is acquired before importing the catalog/scanning runtime. MSIX Test uses its existing isolated profile. Development checkouts each use a separate Electron cache/lock directory under AppData/Roaming/music-molecule/development-profiles; their catalog, preferences and playlist locations are unchanged.

Files outside the catalog receive the same temporary session IDs as dropped files. Opening them does not scan or import them. Missing/unreadable selections produce a notice; if none are playable, the existing queue and playback remain. A newer playback action invalidates a slow earlier request. OS paths remain in the main process; the main renderer can load only an issued one-use request ID.

## Manual checks

1. Quit MSIX Test. In Explorer, right-click an audio file, choose Open with, then Music Molecule MSIX Test (possibly under Choose another app). Do not select an Always/default option unless you want to change Windows defaults.
2. Confirm player-only view, immediate playback, and the file in Lists/Playlist. Repeat with files outside the catalog.
3. With MM already playing, select several files, right-click and choose **Play with Music Molecule MSIX Test**. Windows may omit Open With for multiple selections; use this direct command instead. Confirm one MM window and the replacement queue. Then use **Add to Music Molecule MSIX Test playlist** and confirm that playback/position are unchanged and the tracks appear at the end of Lists/Playlist.
4. Minimize MM to the tray or switch to Compact; open another file. Confirm the existing MM instance restores in the full player view.
5. Open an M3U/M3U8 containing relative paths, repeated entries and an unavailable entry. Confirm order, duplicates, skipped-file reporting, and playback.
6. Launch normally from Start; confirm the usual initial screen. Restart from Settings after an Explorer launch; the original file arguments must not replay.

Automated checks: `node --test scripts/testExplorerOpen.mjs scripts/testIpcBoundaries.mjs scripts/testMusicDrop.mjs scripts/testMsixPackaging.mjs`; `node scripts/testExplorerInstance.cjs` checks real Electron cold/warm handoff in disposable profiles without accessing a catalog.

The native helper is first-party C++ built with the locally installed Windows SDK/Build Tools, with the CRT linked statically. No external SDK downloads are required. Build/test it with `node scripts/buildExplorerCommand.cjs --test`. MSIX packages it as an out-of-process COM surrogate and removes its registration on uninstall. Windows may need a new Explorer window or sign-out/in to reload newly added shell registrations; do not restart Explorer automatically during user work.

`command-test.exe unused <silent-fixture-folder> --menu` inspects Windows' actual multi-file context-menu object without showing or invoking a menu. `--registered` and `--registered-append` exercise the two installed packaged COM commands against generated silent tracks. A direct command invocation alone does not prove Explorer menu visibility.
