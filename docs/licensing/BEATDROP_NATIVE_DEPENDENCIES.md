# BeatDrop native dependency review

Reviewed 13 December 2026. Scope: the native files in our existing BeatDrop 1.5 private add-on. This records evidence and unresolved release requirements; it does not clear the preset/texture collection or the entire application.

## Result

| Component | Verified | Still needed before a public add-on release |
| --- | --- | --- |
| FFmpeg | Actual DLL hashes, runtime version/license/configuration exports; base source matching the pinned recipe hash; full pinned vcpkg source and all 14 FFmpeg patches; LGPL text. | Supplier confirmation of the release's actual source revision, patch set, resolved vcpkg baseline, build instructions and any local changes. Then publish corresponding source and notices with the binary download. |
| Visual C++ runtime | Twelve app-local DLLs from Microsoft's signed 14.52.37025 redistributable; Microsoft's runtime, developer and REDIST materials collected. | Establish the applicable developer license and satisfy its redistribution conditions, or use an authorized prerequisite deployment route. The runtime end-user EULA alone is insufficient. |
| DirectX | Both current DLLs have valid Microsoft signatures. Official D3DX package licenses and file lists collected. | Current bare DLL deployment is not yet documented as authorized. The modern app-local route covers _43, explicitly excludes _31, and its _43 bytes differ from ours. Resolve legacy _31 deployment and use correctly sourced files before release. |

No DLL was replaced, no installer or license acceptance was run, and no public add-on was produced. Production builds and catalogs were untouched.

## Reviewed artifacts

Our private add-on is `BeatDrop-1.5-private.mmvisualizer`, SHA-256 `72ea39c7051a052205fc3a27cf864270943e1bb49a86c42565e538c002090b56`. The upstream portable ZIP is `BeatDrop.v1.5.Portable.zip`, SHA-256 `d56dcdc6bccdebcee0ef83da05d37f52d41280ef5a6d12b54ccc51c5d857fee1`. The original downloaded ZIP's hash matches the GitHub release asset digest.

[Release metadata](evidence/BeatDrop-1.5-release-provenance.json) records the asset identity and the source currently resolved by v1.5. The resolved source commit is `fb3a2bbf9d48d3b9d6deb422a256b79db96b87f5`. The release was initially published on 21 September; the currently downloaded portable asset was created on 4 October, shortly after that commit. Those dates are consistent, but neither release timing nor a current source tag proves which dependency baseline and local changes produced its DLLs.

## FFmpeg: exact binary information and candidate source

The five libraries expose `LGPL version 2.1 or later`. Their actual exported configuration enables shared MSVC x64 builds and disables static builds. It contains no `--enable-gpl`, `--enable-version3` or `--enable-nonfree` flag. Full, unabridged exported configurations and SHA-256 hashes are in [binary evidence](evidence/BeatDrop-1.5-ffmpeg-binary-info.json).

| DLL | Exported library version |
| --- | --- |
| avcodec-63.dll | 63.1.102 |
| avformat-63.dll | 63.1.102 |
| avutil-61.dll | 61.1.102; FFmpeg version 9.0.2 |
| swresample-7.dll | 7.1.102 |
| swscale-10.dll | 10.1.102 |

This is stronger than inferring a license from the DLL names. It still does not prove which source modifications were used.

BeatDrop's saved vcpkg configuration names baseline `07f4812200df3d3c931c0c8a6081d3b21fe2bf9f`. At that revision, its FFmpeg port selects `n9.0.2` and fourteen patches. We downloaded that source archive and verified its SHA-512 against the recipe:

`21bf3fbcdfd2f41ea6edeab40433fecfe362b09ecaa177a652471b54f9357011b4f74dab18245ab1c26f1a473b94205490baecb42289afd2effd603cd0b22b59`

Collected locally under `dist-test/licensing/beatdrop-native/`:

- `ffmpeg-n9.0.2.tar.gz`: complete, unmodified base source, 17,319,950 bytes.
- `vcpkg-07f4812200df3d3c931c0c8a6081d3b21fe2bf9f.tar.gz`: full pinned vcpkg checkout archive, including build helpers and ports.
- `ffmpeg-source-review-candidate.zip`: base source, vcpkg source, binary configurations, patches and review instructions. This is a review kit, not a certified corresponding-source release.

The smaller [saved FFmpeg port directory](evidence/vcpkg-07f4812-ffmpeg) includes every port file, all patches and vcpkg's MIT notice. [FFmpeg's LGPL text](evidence/FFmpeg-9.0.2-COPYING.LGPLv2.1) and [source license explanation](evidence/FFmpeg-9.0.2-LICENSE.md) were copied directly from the verified source archive.

**Why exact source remains unconfirmed:** BeatDrop's saved build workflows run `vcpkg x-update-baseline` before dependency installation. The actual build can therefore use a different baseline from the checked-in configuration. Matching version 9.0.2 and matching source archive/recipe hashes do not prove the release DLLs used this patch set. MSVC toolset version, generated config headers, release build logs and any local source edits are not available in the reviewed payload.

[Supplier request](BEATDROP_NATIVE_SUPPLIER_REQUEST.md) identifies the records needed. The user confirmed posting it on 13 December 2026; a reply is pending.

Once the actual source is established, preserve the full source and applied patches, describe how to rebuild it, include the appropriate license and attribution, and make the corresponding source available with the binary distribution. Follow FFmpeg's suggested same-server source download arrangement and About/download-page notices. Review MM's/add-on's terms so they preserve LGPL modification/replacement and debugging/reverse-engineering rights where required. Do not substitute a link to FFmpeg's homepage for the corresponding source. See [FFmpeg's compliance guidance](https://ffmpeg.org/legal.html).

If the supplier cannot provide the build record, an alternative is to build and test replacement LGPL DLLs ourselves from a fully recorded source/recipe. That would be a separate implementation and compatibility test, not something established by this review.

## Microsoft Visual C++ runtime

The prepared pack includes these twelve 14.52.37025.0 x64 files: `concrt140`, `msvcp140`, `msvcp140_1`, `msvcp140_2`, `msvcp140_atomic_wait`, `msvcp140_codecvt_ids`, `vcamp140`, `vccorlib140`, `vcomp140`, `vcruntime140`, `vcruntime140_1`, and `vcruntime140_threads` (all `.dll`). Their hashes/signature results are recorded in [runtime evidence](evidence/BeatDrop-1.5-vc-runtime-info.json).

The source redistributable is `out-test/vc_redist.x64.exe`, SHA-256 `7aca0477c32519e54d888102ecf02495c8c05f83d61858a73bf75958ddc29835`, obtained through Microsoft's official `https://aka.ms/vc14/vc_redist.x64.exe` endpoint. The existing setup script pins its hash and verifies Microsoft's signature before extracting it. This review did not run that installer.

Microsoft's end-user runtime EULA points to different rights from a developer's redistribution license: it does not itself grant permission to republish its code. The official redistribution guidance says distribution of the runtime installer, merge modules or individual binaries is limited to licensed Visual Studio users under the applicable terms. The 2026 REDIST list includes release VC runtime files and excludes preview/debug materials.

The Visual Studio Community terms include individual development and distribution rights subject to their conditions. This identifies a potential route without assuming a paid edition is required. It does not prove this developer has acquired/accepted that license or that our exact DLL set and final end-user terms satisfy it. Merely finding Build Tools installed or a Microsoft signature does not establish that. Build Tools' separate terms also refer to Visual Studio product licensing and contain an open-source dependency build exception; do not treat that exception as a general redistribution grant.

Review materials saved locally:

- [Runtime EULA, extracted text](evidence/Microsoft-VCRedist-2026-license.txt), with the original DOCX alongside it.
- [Community developer terms](evidence/Microsoft-Community-2026-license.txt), with original DOCX.
- [Build Tools terms](evidence/Microsoft-BuildTools-2026-license.txt), with original DOCX.
- Saved public guidance/REDIST HTML in `evidence/`; original [redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files?view=msvc-170) and [2026 REDIST list](https://learn.microsoft.com/en-us/visualstudio/releases/2026/redistribution).

For a release, record the applicable developer license, validate the release DLL set against its REDIST list, retain Microsoft notices and satisfy distribution requirements. Consider the official centrally serviced prerequisite instead of app-local files; changing deployment requires testing and does not remove licensing conditions.

## Microsoft DirectX

[DirectX binary evidence](evidence/BeatDrop-1.5-directx-binary-info.json) records:

| Current file | File version | SHA-256 | Signature |
| --- | --- | --- | --- |
| d3dx9_31.dll | 9.15.779.0000 | 84167b7df7e97c63f0cc15c1d272cdc7bba942f6f36a8801aec9840825891d0d | Valid Microsoft |
| d3dx9_43.dll | 9.29.952.3111 | 84b900dbd7fa978d6e0caee26fc54f2f61d92c9c75d10b35f00e3e82cd1d67b4 | Valid Microsoft |

BeatDrop's saved project copies these bare DLLs from its portable Redist folder. We did not find an accompanying legacy DirectX EULA/redistributable file list in that portable payload. Its BSD engine license does not grant rights to Microsoft's components.

Microsoft's official `Microsoft.DXSDK.D3DX` NuGet package provides a documented unmodified app-local deployment route for x64 `D3DX9_43.dll`, subject to its license/distribution conditions. We downloaded versions 9.29.952.3 and 9.29.952.8 without installing them and retained their LICENSE, NOTICE and README. Both contain _43 with SHA-256 `36b84dfa0ef9d3ff3549a7ad54d2a8032bd22c879219ee1a959137c4ef8786c4`, different from BeatDrop's current _43. We have not replaced or tested that DLL.

The package explicitly excludes the October 2006 `_31` compatibility DLL and does not support the legacy shader flag that loads it. Therefore, its app-local permission cannot clear the complete current pair. See the [official package explanation and file list](https://www.nuget.org/packages/Microsoft.DXSDK.D3DX/9.29.952.8) and [package license](https://www.nuget.org/packages/Microsoft.DXSDK.D3DX/9.29.952.8/License).

Next deployment choices: obtain the exact legacy redistributable/EULA and use an authorized DirectSetup/prerequisite route for `_31`, or establish with BeatDrop whether that compatibility dependency can be removed in a separately tested build. Microsoft's [legacy DirectX deployment guidance](https://learn.microsoft.com/en-us/windows/win32/dxtecharts/directx-setup-for-game-developers) points to DirectSetup for legacy SDK components. Neither arbitrary DLL copying nor renaming `_43` to `_31` is a solution.

## Additional native notice lead

The candidate vcpkg recipe uses projectm-eval 1.0.7, and BeatDrop's build links the evaluator and NS-EEL shim libraries. Its MIT LICENSE was saved as [projectm-eval evidence](evidence/projectm-eval-1.0.7-LICENSE.md). Include the actual linked source's notices in the eventual native release review; the dynamic-baseline caveat applies here too. This is not a claim that this single notice covers every linked third-party source.

## Evidence checks and remaining actions

[Machine-readable manifest](evidence/beatdrop-native-review.json) records source URLs, archive hashes and evidence hashes. The large source/package archives stay in ignored test output; the report, small licenses/recipes and manifest are intended for Git.

1. Get the release-specific FFmpeg source/build receipt from BeatDrop's author, or build and validate our own fully documented DLL set.
2. Confirm the applicable Microsoft developer redistribution license and choose the runtime deployment route.
3. Resolve `_31` legacy DirectX deployment; if adopting the official NuGet `_43`, test it before replacing the existing file.
4. Add the resulting notices/source links/deployment changes to a new add-on, verify it, and only then update the trusted pack digest. The current pack remains private test material; preset/texture rights are a separate unresolved item.
