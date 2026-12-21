# Windows 11 certification-kit retest: MSIX Test 1.0.35.0

Tested 19 December 2026 in the MM-Certification Hyper-V VM.

- Windows: Windows 11 Enterprise Evaluation, build 10.0.26300.0.
- Kit: 10.0.28000.3231; the report identifies it as current (`LATEST_VERSION=TRUE`).
- App type: Centennial/Desktop Bridge; full run (`PARTIAL_RUN=FALSE`).
- Package: `MusicMolecule.MsixTest_1.0.35.0_x64__c1v4h9kf14aj6`.
- Outcome: overall **WARNING**, with **22 PASS, 1 optional FAIL, 1 WARNING**.

## Findings

The optional Blocked executables test reports the same process-launch imports and executable-name references as the Windows 10 run. It remains an informational Desktop Bridge/S-mode compatibility finding requiring a review of actual runtime launches.

The required DPIAwarenessValidation test again reports that it failed to process the executable. The current kit's diagnostic records the same infrastructure exception: COM `E_FAIL` in `BinaryInfoClass.IsPerMonitorV2DPIAwarenessSet()`. It also detects `SetProcessDpiAwarenessContext` in the app executable and `SetThreadDpiAwarenessContext` in mpv.

The VM's installed executable SHA-256 matches the built payload inspected in the original review. That executable declares `<dpiAware>true/pm</dpiAware>` in its embedded manifest. The diagnostic does not prove that the app is DPI-unaware; it establishes a failure during the kit's inspection. The warning is still unresolved, and upgrading the environment alone did not remove it.

## Next step

Isolate the DPI inspector failure against this exact packaged executable, using the preserved diagnostic and manifest. Compare installed-package and standalone-copy inspection if needed before changing Electron's manifest. Review actual external process launches for the optional finding. No app code or package was changed for this retest, and no Store submission was made.

## Evidence

Local ignored files in the worktree: `dist-msix-test/certification-windows11-1.0.35.0/`:

- `windows11-report.xml`: report retrieved from the VM Downloads folder.
- `windows11-report-info.json`: kit and OS versions.
- `windows11-dpi-diagnostics.json` and `dpi-diagnostic.txt`: current-kit inspection exception and guest executable hash.

The original Windows 10 review is [here](msix-test-1.0.35.0.md).

## Minimal-app comparison completed

MM DPI Probe reproduces the same warning and inspector exception without MM features. See [baseline comparison and next steps](dpi-probe-baseline.md). This narrows the issue to the shared runtime/packaging/checker path.
