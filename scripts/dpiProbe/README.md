# Isolated Electron DPI probe

This is a private certification comparison app, not a replacement build of Music Molecule.

- Electron is pinned to the existing comparison baseline, 37.4.0 (Chromium 138).
- Identity: `MusicMolecule.DpiProbe`; display name: **MM DPI Probe**.
- One normal, opaque, framed BrowserWindow with a static local HTML page; no player, mpv, SQLite, React, file associations, tray, background tasks, external navigation or app dependencies.
- Dedicated profile: `%APPDATA%/MM DPI Probe`, including a separate Chromium cache.
- Sandboxed renderer with context isolation and Node integration disabled.
- Uses the existing local MM test publisher/certificate, executable resource editing, asset generation, PRI indexing and MakeAppx/SignTool workflow.
- Windows target/minimum and full-trust entry point match the MM test package. Native window styling and the removed application features are deliberate comparison differences.

Build from the repository root on Windows:

```powershell
node scripts/dpiProbe/build.cjs
```

Outputs are under the existing ignored `dist-msix-test/dpi-probe/` directory. This leaves the original MM 1.0.35.0 package, installed app, catalog and production output unchanged. The build rejects a different Electron version, stages an allowlisted clean Electron runtime, rejects extra payload resources, verifies that app.asar contains only the three probe files, runs the packaged EXE against a disposable profile, and checks that the signing thumbprint matches the existing MM test certificate. No application or certificate is installed by the build.

## Windows 11 VM check

1. Install `mm-dpi-probe-1.0.0.0-x64.msix`. The VM already trusts its publisher from MM testing.
2. Open **MM DPI Probe**, confirm its window appears, then close it with the title-bar X.
3. Run Windows App Cert Kit as administrator, choose **Validate a Windows app**, then select **MM DPI Probe**. Leave applicable tests selected.
4. Save the report in the VM Downloads folder as `MM-DPI-Probe-certification.xml`.
5. Compare the DPIAwarenessValidation result and diagnostic with MM's report. A matching error implicates the shared runtime/packaging/checker path; it does not by itself distinguish among those causes. A passing probe directs investigation toward MM-specific differences.

Do not add a new DPI manifest declaration or upgrade Electron before collecting this baseline. Keep the test package, full XML report and DPI diagnostic together for repeatability. This test does not establish Microsoft Store approval.

## Explicit PerMonitorV2 comparison

After collecting the unchanged baseline, build the manifest-only comparison:

```powershell
node scripts/dpiProbe/build.cjs --per-monitor-v2
```

This produces version 1.0.1.0 under `dist-msix-test/dpi-probe-v2/`, preserving the baseline output. It adds the 2016 WindowsSettings `dpiAwareness` declaration `PerMonitorV2, PerMonitor` to the probe EXE after builder resource editing and before smoke testing and MSIX signing. The legacy `true/pm` declaration remains. Both builds use exactly the same three app files and Electron version. The probe's package identity stays the same so it updates the probe, not Music Molecule. Extracted before/after manifests are retained alongside the package. Runtime awareness and certification must be measured independently; manifest validation alone does not establish either result.
