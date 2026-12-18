# Release and update status

Reviewed 17 December 2026 for the MSIX Test 1.0.20.0 release.

## Update channels

Microsoft Store MSIX is the current target. Store delivery supplies package updates; a separate Electron self-updater is not needed for that channel. The project contains electron-updater as a dependency, but no update check/feed is wired into the app. No public update endpoint or download is configured.

Direct-download distribution remains undecided. A plain unpacked ZIP has no automatic updates. An MSIX distributed outside the Store needs a configured App Installer update source for automatic updates; publishing a standalone MSIX alone does not configure that. A portable-download notification feed would be a separate implementation after a release location is chosen.

References: [Microsoft distribution guide](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app), [App Installer overview](https://learn.microsoft.com/en-us/windows/msix/app-installer/app-installer-file-overview).

## Current MSIX testing round

MSIX Test 1.0.20.0 packages the changes tested in the development worktree. The certification-kit run remains pending. Version 1.0.20.0 adds Explorer Open With registrations, direct multi-file Play and Add to playlist commands and cold/warm file activation; see [Explorer behavior and manual checks](EXPLORER_OPEN.md).

This round includes explicit tray popup Show/Hide without hover activation, consistent popup placement, owned native file dialogs that temporarily suspend app topmost flags, and theme-aware paused-preview buttons in the tag editor. Butterchurn now remembers the last displayed preset by name; the black-rendering Rovastar - Halcyon Dreams 3 preset was removed, leaving 79. Earlier window-stacking, Tracks search and Butterchurn changes are also included. Native BeatDrop remains disabled/excluded in MSIX. Package identity and signing are still local-test values, not Store submission credentials. See [MSIX testing](MSIX_TESTING.md).

After updating the existing test installation:

1. Confirm the version and that catalog roots, counts, settings and playlists survived the upgrade.
2. Test main/compact always-on-top, tag/editor/cover-search stacking, startup, and image Open/Save dialogs. Cancelling a dialog should return to its requesting window and restore the saved topmost policy.
3. Test Tracks search while playing, then playlist loading, pause/resume, tray controls and reopen.
4. Test manual/scheduled scans, Catalog Report and tag saving on copied music. Pause an editor preview in inherited and separate editor themes; its row and top control should stay highlighted until resumed, stopped, completed or replaced.
5. Test Butterchurn opening, preset selection, player pause/resume, fullscreen, switching tracks and closing. Confirm BeatDrop is absent from the MSIX menu.

Then run the Windows App Certification Kit and review its report. The submission package still needs actual Partner Center identity/publisher information, listing assets, release/support/privacy information, and final third-party notices. Local install success is not Store certification.

## Website

Use no more than three visualizer examples, showing different visual styles. Prefer Butterchurn for the initial Store page because it is the included visualizer. Keep the existing application-view gallery. The local website format FAQ now describes experimental M4A/Ogg/Opus/APE tag editing and read-only WAV; update wording distinguishes Store updates from undecided direct downloads. The site is published at https://stuartambient.github.io/musicapp-intro/ with downloads marked coming soon. Later local tray-copy changes remain drafts until published.
