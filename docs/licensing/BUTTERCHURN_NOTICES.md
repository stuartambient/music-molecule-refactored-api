# Butterchurn distribution notices

Prepared 13 December 2026 for the included Butterchurn 2.6.7 visualizer and the current 34-preset selection from butterchurn-presets 2.4.7. This is the notice implementation for the Butterchurn additions; it is not public-distribution clearance for BeatDrop or a whole-app license audit.

## Files supplied with the application

Every configured production, separate-test, BeatDrop-test and MSIX-test package copies `build/licenses/butterchurn` into `resources/licenses/butterchurn`. The directory contains:

- `NOTICE.txt`: component attribution, the full supplied MIT texts, the declared math-helper terms, and the selected preset credits.
- `LICENSE.butterchurn.txt`: Butterchurn's supplied MIT copyright, permission and warranty notice.
- `LICENSE.butterchurn-presets.txt`: the preset collection's supplied MIT notice.
- `LICENSE.babel-runtime.txt`: the installed Babel runtime's supplied MIT notice.
- `LICENSE.math-extensions.txt`: the published math-extension author, MIT declaration and source revision, followed by the standard MIT terms with the missing upstream notice explained.
- `PRESET-CREDITS.txt`: all selected author/remix names, source archive identity, per-preset raw-source SHA256 values and a description of our build-time conversion.
- `components.json`: exact component versions, package integrity values, preset credits and hashes of the distributed notice files.

These files are plain UTF-8 text/JSON outside ASAR. No BeatDrop pack is needed to obtain them. Existing license text inside npm packages and the compiled preset-module banner is preserved as well.

## Generation and package verification

`node scripts/buildButterchurnNotices.cjs` regenerates the bundle offline from the installed dependency licenses, package lock, pinned preset selection and source evidence. The shared electron-builder `beforePack` hook runs the same generator before copying resources. All package variants inherit that hook and resource mapping. The generated notice files are checked in with LF line endings so hashes survive Windows checkouts.

The generator rejects dependency version/license discrepancies and stale preset attribution. It does not fetch licenses, grant permissions, or mark unreviewed packages cleared. Recheck the notice source when intentionally changing Butterchurn or its dependencies.

`node --test scripts/testButterchurnNotices.mjs scripts/testPlatformPaths.mjs` checks full notice retention, all selected credits, changed/missing packaged files, stale preset attribution, and configuration inheritance. Test-package build checks verify the actual copied files and hashes. The MSIX build checks the unpacked payload, including when using an existing payload with `--pack-only`.

## Evidence and remaining qualification

| Item | Recorded basis | Status |
| --- | --- | --- |
| Butterchurn 2.6.7 | Installed package declares MIT; its full LICENSE is supplied. | Notice implemented. |
| butterchurn-presets 2.4.7 | The inspected archive declares MIT and supplies LICENSE; original preset names and raw-source hashes are retained. | Collection notice and all 34 selected credits implemented. This does not independently establish every original author's chain of rights. |
| @babel/runtime 7.28.3 | Installed package declares MIT and supplies its full LICENSE. | Notice implemented; actual installed version is recorded on generation. |
| ecma-proposal-math-extensions 0.0.2 | npm publication declares MIT, names Rick Waldron and identifies source revision `cbec05a7dd3d38466a9bbb2717a997b7012c6961`. Its reference implementation is embedded in Butterchurn's published JavaScript bundle. | Available attribution and declared terms supplied. The published package and inspected upstream repository contain no standalone LICENSE/copyright notice; that evidence gap remains explicit. No copyright year or rights-holder statement was fabricated. |

The [published metadata snapshot](evidence/Math-extensions-0.0.2-published-metadata.json) records the math-helper evidence. The [current preset manifest](butterchurn-preset-selection.json) lists the selection actually being prepared. Original third-party evidence files remain unchanged. Nothing in this notice work resolves the separate BeatDrop preset/texture restrictions or its native dependency redistribution materials.

Upstream references: [Butterchurn](https://github.com/jberg/butterchurn), [preset collection](https://github.com/jberg/butterchurn-presets), [Babel](https://github.com/babel/babel), [math-extension source](https://github.com/rwaldron/proposal-math-extensions), and [published math-extension metadata](https://registry.npmjs.org/ecma-proposal-math-extensions/0.0.2).

## Issue reply follow-up

On 13 December 2026, the user supplied a reply from GitHub user `ljharb` stating that the explicit SPDX declaration in package.json is sufficient and the missing license file is an oversight. This corroborates the published MIT declaration; it is not represented as confirmation from Rick Waldron. We retain the existing MIT terms and published author attribution. The missing standalone notice is recorded as a documentation omission, rather than a reason by itself to keep requesting permission. No copyright year was invented.
