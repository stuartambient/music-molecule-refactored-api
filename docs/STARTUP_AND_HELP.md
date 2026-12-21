# Startup and page help

Settings → Startup provides an opening-page choice. Automatic opens Covers when the catalog contains tracks and shows the welcome dialog when it is empty. Selecting a particular page skips that dialog on future launches. Opening files from Explorer takes priority over the saved opening page. Startup does not automatically begin playback.

The empty-catalog welcome offers root-folder setup or Player and Playlist for direct file/folder drops. A root folder is a music folder whose subfolders are included in scans. Choosing either welcome action does not change the saved startup preference.

Question-mark buttons explain the current main page/list, AG Grid tag editor, individual metadata form, and cover-search window. Player-only and Compact views do not gain a help button. Help follows the current theme and closes with Escape, its close button, or a click outside the dialog.

## Try it in the development worktree

Run `npm run dev` from the offline-root-scan/music-molecule-ffmpeg-test worktree. Change Settings → Startup, quit the app including its tray process, then start it again. Check help in each page and editing/search window.

To test the empty-catalog welcome without clearing an existing catalog, quit MM and launch a fresh, isolated test profile from PowerShell in that worktree:

```powershell
$env:MUSIC_MOLECULE_TEST_DATA_DIR = Join-Path $env:TEMP ('mm-welcome-' + [guid]::NewGuid().ToString('N'))
try { npm run dev:test } finally { Remove-Item Env:MUSIC_MOLECULE_TEST_DATA_DIR }
```

This creates a separate catalog and preferences under that temporary directory. It does not copy the normal catalog. Files added to this test profile still refer to their real disk paths.

## Validation

Focused startup/navigation/help tests, existing Explorer/drop/path regressions, and isolated Electron UI checks cover preference persistence and failed saves, empty-catalog choices, theme/narrow layouts, dismissal and focus restoration. The Settings UI regression checks cover all six sections.

These source changes require a new package before they appear in MSIX or the Store submission. The previously uploaded Store candidate is unchanged.

The hamburger menu includes Menu help…, with individual explanations for Visualizer, Settings, Update Files, Update Folders, Update Covers, and Catalog report. Opening help leaves the selected page and scan status unchanged.
