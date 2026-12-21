# Minimal Electron DPI probe: baseline result

The user ran Windows App Certification Kit against **MM DPI Probe 1.0.0.0** in the Windows 11 VM on 20 December 2026.

| Item | Music Molecule MSIX Test | MM DPI Probe |
| --- | --- | --- |
| Version | 1.0.35.0 | 1.0.0.0 |
| Electron | 37.4.0 | 37.4.0 |
| Certification kit | 10.0.28000.3231 | 10.0.28000.3231 |
| Windows VM | Enterprise Evaluation 10.0.26300 | Same |
| Package type | Centennial/Desktop Bridge | Same |
| DPI manifest declaration | `dpiAware=true/pm` | Same |
| Result | 22 PASS, 1 optional FAIL, 1 WARNING | Same |
| DPI inspector | COM `E_FAIL` in `IsPerMonitorV2DPIAwarenessSet()` | Same |

## Interpretation

The error reproduces in a static-window app without MM's playback, catalog, mpv, React renderer, themes, tray, Explorer extension or window-manager code. This rules out those features as necessary triggers for this DPI warning. The shared Electron/packaging/checker path remains under investigation; the comparison does not identify a single root cause or establish that Windows actually runs the app DPI-unaware.

The optional Blocked executables finding also persists in the minimal runtime. Its strings/imports are in Electron/Chromium runtime files; this probe has no app-specific process-launch commands. The full MM package still needs its separate review of actual process launches.

## Controlled package preparation

The first local probe build copied old catalog backups from the installed development Electron runtime's resources directory. It was caught before any VM attachment. The untransferred package and ISO were discarded. The corrected builder stages only allowlisted Electron runtime files and language packs, requires an otherwise empty runtime resources directory, requires payload resources to contain only app.asar, and verifies that the archive contains only main.cjs, index.html and package.json. The corrected package was rebuilt, smoke-checked, signed and transferred. Original backups were preserved.

Verified transferred package SHA-256: `d84b2e9728255d21c1a527c61388d65c999b1b2d13aa2a51754a1bcc71a667b5`.
Signing thumbprint matches the existing local MM test certificate. MM's 1.0.35.0 package was unchanged.

## Next isolation steps

1. Check actual Windows DPI awareness of the running minimal app independently of the certification inspector.
2. Compare inspection of the unchanged Electron executable, the resource-edited probe executable, and installed versus ordinary filesystem copies to separate runtime, executable editing and package-location effects.
3. Keep any manifest experiment confined to a new probe build/version. Do not upgrade Electron or alter MM based only on the checker warning.

Sources: [probe build and instructions](../../scripts/dpiProbe/README.md); [MM Windows 11 retest](msix-test-1.0.35.0-windows11.md).

Ignored local evidence: `dist-msix-test/dpi-probe/certification-windows11/probe-report.xml`, `probe-report-evidence.json`, `dpi-diagnostic.txt`; package metadata and extracted manifest are in the parent output directory.
