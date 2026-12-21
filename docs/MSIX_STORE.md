# Microsoft Store submission candidate

The Store build is separate from both the production output and the local MSIX Test app. Work from the development worktree, not the regular production checkout.

Assigned Partner Center identity (provided by the publisher):

| Field | Exact value |
| --- | --- |
| Package/Identity/Name | StuartAmbient.MusicMolecule |
| Package/Identity/Publisher | CN=DC081C1D-E145-4F3C-B3C0-00A659DAFD40 |
| Package/Properties/PublisherDisplayName | StuartAmbient |

Build:

```powershell
npm run build:msix:store -- --version 1.0.0.0
```

Output: `dist-msix-store/music-molecule-store-1.0.0.0-x64.msix`. Compiled source goes to `out-msix-store`; all generated Store output is ignored by Git and excluded from regular packaging. The manifest is generated from the tested desktop MSIX declarations, with the assigned Store identity and separate Explorer command CLSIDs. Native Explorer labels omit MSIX Test. Store app data is under `%LOCALAPPDATA%/Music Molecule Store` (subject to Windows packaged-app filesystem virtualization); it starts with an empty catalog and preferences rather than importing production or MSIX Test data. It is not labelled as a test profile.

The candidate is unsigned for Partner Center upload. It is not intended for direct double-click installation. Microsoft re-signs accepted MSIX packages during publishing. No new certificate is created or trusted by this build. To test local installation of the exact Store identity, a separately signed local copy and the corresponding explicit trust procedure would be necessary. Do not edit the installed MSIX Test identity or overwrite its package for that purpose.

BeatDrop remains disabled and excluded. Butterchurn's 79 presets and checked notices remain included. DPI behavior stays at the existing Electron declaration; the probe-only V2 experiment is not incorporated. See `certification/dpi-inspector-path-comparison.md` for the documented WACK inspection warning.

## Candidate 1.0.0.0 — 2026-12-20

- Package size: 194,749,672 bytes.
- SHA-256: `3f224e606711514c9dd3cc34ed7e3626e684598588d43c86a48ff8a8b50bab8d`.
- Finished package manifest independently read from the MSIX ZIP: all three assigned identity values match; version 1.0.0.0; executable music-molecule.exe; no package signature.
- Package checks: empty preferences; expected SQLite native addon, mpv and application icon; verified Butterchurn notices; resources allowlist; no catalog databases, backup files, environment files or native BeatDrop payload.
- Twenty focused platform/path/MSIX identity tests passed. Both Store and MSIX Test native Explorer COM tests passed, including distinct command labels and supported/unsupported file and folder selections.
- Unpacked Store candidate smoke check passed: normal UI without a test badge, fresh separate catalog, sandboxed preload bridge, bundled mpv device query, AG Grid editor startup and clean exit. No music was scanned or edited. It created a fresh Store profile on the host; no pre-existing profile was used.
- Existing MSIX Test 1.0.35.0 artifact SHA-256 remains `DB585471158597685BA483FA272116A2DBF67FA62400BD2F18DE421C6B2BEAB3`.

This is a submission candidate, not a Microsoft-certified release. No package has been installed or uploaded by the build, and no app has been published. Full installed-package/Store activation checks under this new identity, final third-party notice review, privacy/support information, listing screenshots, pricing/availability, age ratings and certification notes remain before the final Submit action. Preserve the DPI evidence for the notes and any Microsoft support follow-up.

References: [Microsoft package identity requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements), [Store signing](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements#code-signing-for-microsoft-store-submissions).
