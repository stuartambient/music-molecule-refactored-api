# Opening music from Explorer

MSIX Test 1.0.20.0 registers two native packaged Explorer commands: **Play with Music Molecule MSIX Test** and **Add to Music Molecule MSIX Test playlist**. Play appends the selection to the queue and starts the first newly added track. Files and folders preserve whether Lists are visible. Add appends in selection order. A playing or paused track keeps its position; an empty/stopped player starts the first newly added track. In the full player, Add preserves whether Lists/Playlist is open or closed. In Compact mode, Add keeps its Playlist panel open or closed as it was. Both target the supported extensions explicitly, independently of the default player. This command is MSIX-specific; the unpacked build does not install a shell extension.

Installed MSIX packages advertise Music Molecule in Open With for MP3, FLAC, WAV, Ogg/OGA, Opus, M4A, AAC, APE, DSF and M3U/M3U8. The installer build declares the same file types. An unpacked directory alone does not register associations. The app does not set Windows UserChoice defaults; the listener chooses their default player in Windows.

Opening one or more audio files appends to Lists/Playlist and starts the first newly added available track. Lists remain open or closed as they were; when visible, Playlist is selected. Opening a playlist uses the existing M3U reader, preserving entry order and duplicates. A normal Start-menu launch still opens the normal initial page. Playback uses the selected engine; broader codec support still requires mpv where the built-in engine cannot play a format.

Already-running instances restore from the tray/compact view and receive the request. Requests arriving before the main renderer is initialized wait for readiness. The single-instance lock is acquired before importing the catalog/scanning runtime. MSIX Test uses its existing isolated profile. Development checkouts each use a separate Electron cache/lock directory under AppData/Roaming/music-molecule/development-profiles; their catalog, preferences and playlist locations are unchanged.

Files outside the catalog receive the same temporary session IDs as dropped files. Opening them does not scan or import them. Missing/unreadable selections produce a notice; if none are playable, the existing queue and playback remain. A newer playback action invalidates a slow earlier request. OS paths remain in the main process; the main renderer can load only an issued one-use request ID.

## Manual checks

1. Quit MSIX Test. In Explorer, right-click an audio file, choose Open with, then Music Molecule MSIX Test (possibly under Choose another app). Do not select an Always/default option unless you want to change Windows defaults.
2. Confirm immediate playback, the file in the queue, and unchanged Lists visibility. Repeat with files outside the catalog.
3. With MM already playing, select several files, right-click and choose **Play with Music Molecule MSIX Test**. Windows may omit Open With for multiple selections; use this direct command instead. Confirm one MM window, the existing queue followed by the new selection, and playback starting at the first newly added track. Then use **Add to Music Molecule MSIX Test playlist** and confirm that playback/position are unchanged, Lists visibility is unchanged, and the tracks appear at its end.
4. Minimize MM to the tray or switch to Compact; open another file. Confirm the existing MM instance restores while preserving Lists visibility.
5. Open an M3U/M3U8 containing relative paths, repeated entries and an unavailable entry. Confirm order, duplicates, skipped-file reporting, and playback.
6. Launch normally from Start; confirm the usual initial screen. Restart from Settings after an Explorer launch; the original file arguments must not replay.

Automated checks: `node --test scripts/testExplorerOpen.mjs scripts/testIpcBoundaries.mjs scripts/testMusicDrop.mjs scripts/testMsixPackaging.mjs`; `node scripts/testExplorerInstance.cjs` checks real Electron cold/warm handoff in disposable profiles without accessing a catalog.

The native helper is first-party C++ built with the locally installed Windows SDK/Build Tools, with the CRT linked statically. No external SDK downloads are required. Build/test it with `node scripts/buildExplorerCommand.cjs --test`. MSIX packages it as an out-of-process COM surrogate and removes its registration on uninstall. Windows may need a new Explorer window or sign-out/in to reload newly added shell registrations; do not restart Explorer automatically during user work.

`command-test.exe unused <silent-fixture-folder> --menu` inspects Windows' actual multi-file context-menu object without showing or invoking a menu. `--registered` and `--registered-append` exercise the two installed packaged COM commands against generated silent tracks. A direct command invocation alone does not prove Explorer menu visibility.

## Folder selections (MSIX Test 1.0.23.0)

The same Play/Add commands are registered on selected filesystem folders, including multiple folders and mixed folder/audio selections. The native helper passes folder paths to the main process; full discovery is performed after activation. Menu visibility uses only a bounded audio-presence probe when Explorer permits background state evaluation.

Folders include audio recursively. Names are sorted naturally within each directory (Disc 2 before Disc 10). Playlist/CUE/text/image files encountered inside folders are ignored; explicitly selected M3U/M3U8 files still work. Overlapping folder/audio selections are de-duplicated by full normalized path; repeated entries in an explicit playlist are preserved. Child junctions and symlinks are skipped to avoid loops, and unreadable folders are reported while other selected folders continue. Empty selections preserve current playback and playlist. Audio preparation runs in batches of 250 through the existing catalog/temporary-track loader; no catalog imports are performed.

Folder launch arguments, including drive roots with trailing backslashes, survive cold and second-instance handoff and are removed on a Settings restart. `node --test scripts/testExplorerFolders.mjs` covers traversal, order, overlap, unreadable paths, loops, batching and launch flags. The native harness checks folder acceptance and Windows command-line quoting; `--folder-menu`, `--registered-folder`, and `--registered-folder-append` check the installed folder commands using generated silent fixtures.

## Current queue and view behavior

Explorer Play preserves existing playlist entries, appends files/folders in selection order, and starts the first newly added track. It preserves Lists visibility and selects Playlist when Lists are visible. As before, Play switches Compact to the full player. A repeated track starts at its newly appended occurrence.

Explorer Add preserves a playing or paused track. If no track is loaded, it starts the first newly added track while keeping older queue entries. Full-player Add preserves Lists visibility; Compact Add preserves both Compact mode and whether its Playlist panel was open or closed.

Drag/drop uses these same rules: player drops act as Play, and Playlist drops act as Add. Both accept files, folders and explicit playlists through the same loader. Installed Explorer menu registration remains MSIX-specific.

Additional manual checks: Add files and folders to collapsed and expanded Compact, both while playing/paused and with an empty/stopped player. Confirm panel visibility and current playback are preserved, and that idle playback starts at the new selection. Repeat in the full player and confirm Playlist is revealed.

## Folder command visibility

Play/Add are hidden for folders confirmed to contain no supported audio, including video-only (such as MKV), empty, and playlist-only folders. The probe checks child folders recursively, skips reparse-point entries, and uses the same advertised audio-extension list. Explicitly selected playlists remain supported. Folder probing runs on a thread-pool callback with the DLL held loaded until the callback returns. GetState always returns a definite S_OK state: its fast path waits at most 25 ms for the probe, its permitted slower path waits at most 150 ms, and unfinished checks leave the command enabled. Completed decisions are retained for two seconds for the same selection. This avoids the installed classic menu leaving E_PENDING commands grayed out. The probe checks at most 4096 entries, 128 directories, depth 32 and a 150 ms work budget; an individual filesystem call can still take longer. If the result is inconclusive because a folder is large, unreadable or the work budget expires, the commands remain available and the app performs its normal discovery after activation. No audio is decoded, no files are changed, and no catalog lookup is required to build the menu.

Native tests cover audio/video-only/empty/playlist-only folders, nested audio and video, mixed selections, definite fast-path state evaluation and both Store/Test variants. The installed-command harness explicitly checks GetState(FALSE), rather than forcing a slow re-query that could conceal a disabled fast-path command. Changes require rebuilding and installing MSIX; running the worktree alone does not replace an installed shell extension.
