# MSIX Test 1.0.35.0: local certification-kit review

Run: 19 December 2026. Source application commit: `5543e08`.
Package: `MusicMolecule.MsixTest_1.0.35.0_x64__c1v4h9kf14aj6`.
Environment: Windows 10 Pro 10.0.19045; Windows App Certification Kit 10.0.19041.685.

## Outcome

The run completed in approximately 3 minutes 20 seconds. Overall result: **WARNING**.
24 tests: **22 PASS, 1 optional FAIL, 1 WARNING**. The report marks `PARTIAL_RUN=FALSE`.
This is a local pre-submission result, not Microsoft Store approval.

| Test | Result | Review |
| --- | --- | --- |
| Blocked executables (88; optional) | FAIL | Process-launch imports and executable-name references in Electron, mpv and packaged assets. Microsoft documents this test as informational for Desktop Bridge and S-mode compatibility. Review actual external-process calls separately from string matches. |
| DPIAwarenessValidation (92; required) | WARNING | The kit failed to process the executable with COM `E_FAIL` in `IsPerMonitorV2DPIAwarenessSet()`. The executable manifest declares `<dpiAware>true/pm</dpiAware>`, and the diagnostic detects DPI-awareness APIs. The inspected build executable matches the installed payload byte-for-byte. This warning remains unresolved; it does not establish that MM is DPI-unaware. |

## Next steps

1. Recheck the DPI finding with a current certification kit on supported Windows 11 before Store submission; preserve this diagnostic for comparison. Do not rewrite the Electron manifest solely to silence the old-kit warning.
2. Review the optional blocked-executable findings for real runtime launches. Electron subprocesses and bundled mpv are part of the application; string matches in ICU/locales/assets are not proof of executed commands. Review shell/helper calls within packaged dependencies and consider excluding build-only files without removing required licensing materials.
3. Prepare the Partner Center application identity/publisher, listing, support/privacy information and required third-party notices. The current package uses a local-test identity and certificate.
4. Build and validate the final Store-identity package after those items are ready. No package was submitted or published during this run.

## Test results

| Test | Required | Result |
| --- | --- | --- |
| Install signed driver and executable files | No | PASS |
| User account control run level | No | PASS |
| Application count | No | PASS |
| App manifest | Yes | PASS |
| File association verbs | No | PASS |
| Registry checks | No | PASS |
| Enterprise Features | Yes | PASS |
| Resource Packages | Yes | PASS |
| Banned file analyzer | Yes | PASS |
| Private code signing | Yes | PASS |
| App resources | No | PASS |
| Branding | Yes | PASS |
| Debug configuration | No | PASS |
| Special use capabilities | Yes | PASS |
| ExclusiveTo attribute | Yes | PASS |
| Type location | Yes | PASS |
| Type name case-sensitivity | Yes | PASS |
| Type name correctness | Yes | PASS |
| General metadata correctness | No | PASS |
| Properties | Yes | PASS |
| Archive files usage | No | PASS |
| Blocked executables | No | FAIL |
| Platform appropriate files | No | PASS |
| DPIAwarenessValidation | Yes | WARNING |

## Evidence

Generated XML and diagnostic files are retained in the worktree under `dist-msix-test/certification-1.0.35.0/`:
- `report.xml`: complete kit report.
- `status.json`, `package.json`, `test.stdout.log` and `test.stderr.log`: run status, identity and output.
- `executable.manifest.xml`, `dpi-diagnostic.txt`, `payload-check.json`: DPI declaration, inspection exception and payload identity check.

The outputs are local ignored artifacts; the test package and production build were not rebuilt or modified by certification.

## Microsoft references

- [Certification-kit workflow and supported test environment](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-app-certification-kit)
- [Desktop Bridge required and optional tests](https://learn.microsoft.com/en-us/windows/uwp/debug-test-perf/windows-desktop-bridge-app-tests)
- [DPI-awareness manifest declarations](https://learn.microsoft.com/en-us/windows/win32/hidpi/setting-the-default-dpi-awareness-for-a-process)

## Windows 11 retest completed

The current-kit retest is complete on Windows 11. It produced the same counts and DPI infrastructure exception. See [Windows 11 evidence and next step](msix-test-1.0.35.0-windows11.md). The DPI warning can no longer be attributed solely to the old test environment.
