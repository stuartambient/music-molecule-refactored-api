# Explicit PerMonitorV2 probe — 1.0.1.0

Prepared 2026-12-20. No Music Molecule application code or production package changed.

The existing isolated Electron 37.4.0 probe now has an optional `--per-monitor-v2` build. Baseline output stays under `dist-msix-test/dpi-probe`; experimental output is under `dist-msix-test/dpi-probe-v2`. Both use the same probe app files and runtime version. Package identity remains MusicMolecule.DpiProbe; experimental package version is 1.0.1.0.

Only the probe EXE manifest receives a new declaration:

```xml
<dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>
```

The legacy true/pm declaration and existing manifest structure remain. mt.exe extracts the original, embeds the modified manifest, and extracts it again for verification. Its separate standalone validation mode rejected the baseline's lack of an application definition identity, so that unrelated identity was not introduced. Actual extraction, successful startup, and independent runtime measurement were used instead.

Build checks passed: clean allowlisted runtime, only app.asar in resources, exactly three files inside app.asar, sandbox/context-isolation settings, disposable profile startup, expected Electron version, and expected signing certificate. The signed MSIX signature is Valid.

Package: mm-dpi-probe-1.0.1.0-x64.msix

SHA-256: c251c7d013ce6b81923862b5446a24ab0c4b50f6f7d31cdef328fb69f554e4c9

Certificate thumbprint: 5602B920EE808D5F9665B38BB6D7EC46490BFB91 (existing MM test publisher).

## Host runtime result

Read-only Win32 awareness queries at 2026-12-20T16:50:21Z on Windows 10 build 19045:

- Probe main process 15024: PerMonitorV2.
- Probe window 526352, title MM DPI Probe: PerMonitorV2, 96 DPI. Launched hidden for this diagnostic.
- Other enumerated probe windows: PerMonitorV2.
- Running installed Music Molecule MSIX Test remains PerMonitorV1.

The hidden probe window was closed via WM_CLOSE to its verified window handle after CloseMainWindow did not find a visible main window. The isolated probe exited; MM remained running. Raw measurement: runtime-dpi-v2-host.json.

This proves the declaration takes effect on the host. It does not yet prove the installed VM runtime mode, successful certification, mixed-monitor scaling behavior, or compatibility of MM's complete UI with V2.

## Next VM check

Virtual DVD label MM_DPI_V2 contains only the new probe MSIX and the existing public test certificate. Update MM DPI Probe using the 1.0.1.0 MSIX; the certificate is already trusted from prior tests. Open and close the probe, then run all applicable certification tests for MM DPI Probe. Save a separate report as MM-DPI-Probe-V2-certification.xml in VM Downloads. Preserve the earlier baseline report.

## Windows 11 certification result — 2026-12-20

Retrieved MM-DPI-Probe-V2-certification.xml from the VM Downloads folder. Installed package MusicMolecule.DpiProbe_1.0.1.0_x64__c1v4h9kf14aj6. Kit 10.0.28000.3231; full Centennial test run; report generation time 12/20/2026 9:01:43 AM (guest local time).

Result: 22 PASS, one optional FAIL (Blocked executables), one required WARNING (DPIAwarenessValidation). No test-result changes from the baseline probe.

The DPI diagnostic still throws COM E_FAIL at BinaryInfoClass.IsPerMonitorV2DPIAwarenessSet(), through AppManifestContainsDPIAwarenesElement and IsDPIAwarePackage, line 174. It then emits the same generic not-DPI-aware message.

The installed guest EXE SHA-256 is 743F8665FE06870CAA26B11713378D4CD195CDBD5BF4D9C78985C1408300F148, matching the host V2 payload EXE. Thus the report is from the intended updated binary, not an old installation. The explicit V2 declaration changes observed host runtime awareness but does not resolve the kit's static inspection exception. Actual installed guest runtime DPI mode remains unmeasured.

Raw report and diagnostics are preserved under dist-msix-test/dpi-probe-v2/certification-windows11. Music Molecule application code and package remain unchanged. Do not merge the V2 declaration into MM solely as a certification fix: that experiment did not clear the warning. Next useful isolation is invoking the kit's binary inspector against the original and resource-edited probe files in ordinary paths versus installed package paths, or preparing a minimal reproducible issue for Microsoft with both manifests, runtime measurements and the exception.
