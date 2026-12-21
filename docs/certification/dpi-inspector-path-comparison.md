# Certification binary inspector: installed path comparison

Measured 2026-12-20. No application code, Windows permissions, package registration or persistent system settings changed. Temporary executable copies were inspected, not launched.

## Result

On Windows 10 build 19045 with WACK 10.0.19041.685, and Windows 11 build 26300 with WACK 10.0.28000.3231, the kit's BinaryInfo COM component can load the installed MM EXE and read its PE image type. However, GetRunlevel, HasDpiManifest, GetDPIAware and IsPerMonitorV2DPIAwarenessSet throw E_FAIL (0x80004005) when the file is in its installed WindowsApps location.

Byte-identical copies of the installed EXE in ordinary directories allow those same manifest methods to return normally. A directory containing spaces also works. The Windows 11 comparison reproduces this with both full MM and the isolated V2 probe.

| Environment and binary | Installed WindowsApps location | Ordinary copy | Copy in path containing spaces |
| --- | --- | --- | --- |
| Windows 10, MM 1.0.35.0 | Manifest methods throw E_FAIL | DPI manifest true; DPI aware true | Same successful readings |
| Windows 11, MM 1.0.35.0 | Manifest methods throw E_FAIL | DPI manifest true; DPI aware true | Same successful readings |
| Windows 11, V2 probe 1.0.1.0 | Manifest methods throw E_FAIL | DPI manifest true; DPI aware true | Same successful readings |

The Windows 10 original Electron EXE, baseline probe and V2 probe also return DPI-aware true when inspected in ordinary paths. Neither EXE renaming/resource editing nor missing DPI-awareness declarations are necessary explanations for the installed-path exception.

The V2-specific inspector method returns false even for the explicit `PerMonitorV2, PerMonitor` probe declaration in ordinary paths. This differs from the independent Win32 runtime measurement, which reports PerMonitorV2 for the probe. Do not interpret that return value as proof of runtime unawareness. The comma-separated fallback declaration versus the inspector's parsing remains a separate question, not tested by this comparison.

## Byte identity

- MM installed EXE and all copies, both operating systems: SHA-256 `5946091D3478E1739D6CA26F2B55E835108AF6EBDE949C10E2559737921F5171`.
- V2 probe installed EXE and all copies: SHA-256 `743F8665FE06870CAA26B11713378D4CD195CDBD5BF4D9C78985C1408300F148`.

## Limits

These are diagnostic calls to the kit's internal component, not substitute certification runs. The full V2 certification run still has 22 passes, one optional blocked-executables failure and one required DPI warning. The evidence isolates a location/context-sensitive manifest inspection failure. It does not distinguish WindowsApps access restrictions from a toolkit implementation issue, prove Microsoft Store acceptance, or justify changing WindowsApps permissions.

Remote PowerShell initially produced E_NOINTERFACE before inspection. A normal 64-bit STA Windows PowerShell subprocess in the VM successfully activates the component and produces the comparable results above. Its generated diagnostic scripts use process-scoped execution policy only; there was no persistent policy change. Earlier malformed-target diagnostic attempts are not included as binary results.

## Preserved evidence

Under `dist-msix-test/dpi-probe-v2/binary-inspection/`:

- `binary-dpi-host.json`: original Electron, probes and installed MM.
- `binary-dpi-host-paths.json`: same-byte MM installed/copy comparison.
- `binary-dpi-vm-sta-paths.json`: successful Windows 11 MM and V2 probe installed/copy comparison.
- `inspect-binary-dpi.ps1`: cleaned read-only inspection routine accepting explicit targets.

Next: provide Microsoft with the minimal probe, the unchanged versus V2 manifests, WACK report/exception, runtime measurements and same-byte path matrix. A report draft is prepared separately; nothing has been posted or sent.
