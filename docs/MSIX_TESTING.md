# Isolated MSIX test package

This is a local compatibility trial, not a Microsoft Store submission. It uses the existing Electron version and does not publish anything.

## Build

From the development worktree, run `npm run build:msix:test -- --sign` on Windows. Visual Studio is not required; the script locates MakeAppx and SignTool in the Windows SDK. A non-exportable private key is created in the current user's Personal certificate store. Only the public certificate is exported.

Outputs are in `dist-msix-test/`; compiled code is in `out-msix-test/`. Production `dist/`, the unpacked `dist-test/` trial, and personal preferences are separate. The build rejects a payload without the compiled MSIX isolation flags, empty packaged settings, mpv and native SQLite. It also rejects catalog/environment files inside the application archive.

Package identity: `MusicMolecule.MsixTest`. Publisher: `CN=Music Molecule MSIX Test`. The default version is the project version plus a fourth component. These are test identities and must be replaced with Partner Center identity information for a real Store submission.

## Install and launch

Run Windows PowerShell: `powershell.exe -NoProfile -File scripts/installMsixTest.ps1 -CheckOnly` to validate the signed artifact without changing Windows trust or installed packages.

For installation, run `powershell.exe -NoProfile -File scripts/installMsixTest.ps1 -Elevate`. Windows may show a UAC administrator prompt. This imports **only the public local-test certificate** into Local Computer / Trusted People, validates the package signature, and installs the distinct test application. It does not add a root CA. Do not use this script to install arbitrary packages or certificates.

Launch **Music Molecule MSIX Test** from Start. The title includes MSIX TEST and the application uses a dedicated `Music Molecule MSIX Test` data profile; it ignores the regular test-data environment override. MSIX may redirect the physical AppData location into its package data area. It starts with an empty catalog/settings; it never copies a production catalog automatically.

Test folder selection/scanning, SQLite, artwork, mpv and built-in playback, tag edits on copied music, settings, playlists, tray controls, restart and reopen. A copied production catalog still references real music; do not use it for tag-write tests.

## Test an update

Close the MSIX test application first. Run `npm run build:msix:test -- --version 1.0.1.0 --sign`, then the install command again. The same package identity and certificate are reused. Check that settings, catalog entries and playlists survive the update. Keep version 1.0.0.0 for comparison; creating the newer artifact does not delete earlier MSIX files.

## Remove the trial

Remove **Music Molecule MSIX Test** in Windows Settings / Apps when finished. MSIX-owned app data may be removed on uninstall; export anything needed first. Data stored outside the package may remain. The test certificate stays trusted until explicitly removed from Local Computer / Trusted People using its thumbprint in `dist-msix-test/signing-info.json`. Removing the package does not remove that certificate. Do not delete other certificates.

The signing certificate is for local testing only. The Store release will use Microsoft Store signing and requires its own certification, listing, package identity and release readiness checks.

## Application artwork

The application, executable and MSIX tile use the existing blue/cyan/pink tray molecule. The startup splash uses the same design. To regenerate the checked-in PNG, multi-size Windows ICO and macOS ICNS files from `src/main/assets/tray.svg`, run `node scripts/generateAppIcons.cjs`. The tray artwork itself is unchanged. Both isolated Windows packaging configurations enable executable resource editing so their executable icon matches the application.

MSIX packaging also generates scale-specific and target-size transparent icon variants, including unplated icons, and uses the Windows SDK MakePri tool to index them in `resources.pri`. This prevents Windows from shrinking the taskbar icon onto a background tile.

## Explorer integration

The next Explorer-enabled test package registers Open With file associations. See [behavior and test steps](EXPLORER_OPEN.md). Installation advertises the handler without changing an existing Windows default player.

## Local certification-kit review

MSIX Test 1.0.35.0 was tested on 19 December 2026. The local kit completed with overall WARNING: 22 PASS, one optional blocked-executable FAIL and one DPI-inspection WARNING. See [review and next steps](certification/msix-test-1.0.35.0.md). This does not constitute Microsoft Store approval.
