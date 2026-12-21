# Draft — not submitted

Suggested title: **WACK DPIAwarenessValidation throws E_FAIL for installed MSIX EXEs but reads identical copies outside WindowsApps**

We are investigating a Windows App Certification Kit DPI warning for a full-trust packaged Electron desktop application. A minimal Electron 37.4.0 app reproduces it with one static, opaque, framed window and no application dependencies or external process-launch features.

Environment:

- Windows 11 Enterprise Evaluation 10.0.26300.0, WACK 10.0.28000.3231 (report indicates latest version).
- Also reproduced the location-sensitive BinaryInfo results on Windows 10 19045 with WACK 10.0.19041.685.
- x64 MSIX, full-trust desktop application; full Centennial certification run.

The DPI test emits `Failed to process the binary` and then `The app ... is not DPI Aware`. Its diagnostic contains:

```text
COMException: Error HRESULT E_FAIL has been returned from a call to a COM component.
at Microsoft.Windows.SoftwareLogo.BinaryInfo.Interop.BinaryInfoClass.IsPerMonitorV2DPIAwarenessSet()
at ...DPIAwarenessValidation.AppManifestContainsDPIAwarenesElement(...)
at ...DPIAwarenessValidation.IsDPIAwarePackage(...)
```

To isolate the failure, we used the installed kit's BinaryInfo interop component in a normal x64 STA Windows PowerShell process. For the EXE under `%ProgramFiles%\WindowsApps\<package>`, `LoadBinary` and `GetImageType` succeed, but `GetRunlevel`, `HasDpiManifest`, `GetDPIAware` and `IsPerMonitorV2DPIAwarenessSet` throw E_FAIL.

Copying that EXE to an ordinary temporary directory, without modifying any bytes, makes all four manifest queries return normally. `HasDpiManifest` and `GetDPIAware` then return true. The same works with a space-containing directory name. SHA-256 hashes match before and after copying. Both the full application and minimal probe exhibit this behavior on the current Windows 11 kit.

The original probe declares legacy `dpiAware=true/pm`. We also tested an isolated probe update adding:

```xml
<dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>
```

The explicit declaration changes actual host runtime process/window awareness to PerMonitorV2 according to `GetDpiAwarenessContextForProcess`, `GetWindowDpiAwarenessContext` and `AreDpiAwarenessContextsEqual`. Nonetheless, the installed V2 probe receives the identical WACK inspection exception. The installed guest EXE hash matches the independently measured host payload. Guest runtime awareness has not yet been measured.

Separate observation: `IsPerMonitorV2DPIAwarenessSet` returns false for this comma-separated V2 declaration when inspecting the ordinary copy, despite Win32 reporting V2 at runtime. We have not yet compared a V2-only declaration, so this is not a confirmed parser defect.

Could you advise why the component's manifest-reading methods fail only for the installed WindowsApps path, and how to obtain a valid DPI certification result without changing protected-directory permissions? Is there an updated kit or documented reporting route for this exception?

Available supporting materials: minimal probe source and build instructions, baseline and modified executable manifests, full certification XML and DPI diagnostic, independent runtime measurements, and the byte-identical installed/copy inspection matrix. The test MSIX is privately signed for local testing; no Store submission or acceptance is claimed.
