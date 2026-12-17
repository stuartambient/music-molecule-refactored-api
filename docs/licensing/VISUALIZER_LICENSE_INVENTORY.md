# Visualizer licensing inventory

Latest asset follow-up: [16 December 2026 candidate hash/license review](BEATDROP_PERMISSIVE_CANDIDATE_REVIEW.md). Explicit maintainer grants establish the asset-license basis for ten original clocks (BSD-3-Clause) and 30 selected Milksplat ports (MIT chosen for originals and HLSL adaptations). The current private dev pack uses 35 compatible presets; see [runtime checks and exclusions](BEATDROP_CURATED_RUNTIME_TEST.md). Native dependency checks still precede any public add-on release.

Reviewed 13 December 2026, after application merge `5122ad6`.

This report covers the visualizer additions: included Butterchurn, twelve selected presets, and the optional private BeatDrop 1.5 pack. It is an inventory and release-gap assessment, not public-distribution clearance or a full license audit of Music Molecule. Existing Electron, mpv and the rest of the application dependency tree need their own release review. No public package was uploaded and no permissions were requested from third parties.

## Notice implementation follow-up

The original inventory below records the twelve-preset snapshot. The current worktree selection has 79 presets after removing the black-rendering Rovastar - Halcyon Dreams 3. Butterchurn notice generation and package inclusion are now implemented; see [distributed notices, checks and remaining evidence qualification](BUTTERCHURN_NOTICES.md) and the [current preset selection](butterchurn-preset-selection.json). The math-helper package declares MIT but still lacks a standalone upstream copyright notice; the linked notice follow-up records the supporting issue reply and treats this as a documentation omission. This follow-up does not clear the BeatDrop collection or other application components.

## Native dependency follow-up

The [native dependency review](BEATDROP_NATIVE_DEPENDENCIES.md) now records actual FFmpeg version/license/configuration exports, a hash-verified candidate source/build kit, and Microsoft runtime/DirectX redistribution materials. Exact release-source provenance and parts of Microsoft deployment remain unresolved; the add-on remains private test material.

## Findings

- **Included Butterchurn:** the engine and preset collection declare MIT licenses. The current test package contains Butterchurn's license in ASAR; the selected-preset copyright/license text survives renderer minification. Preserve these notices in the release and check the other embedded dependency notices. Individual preset attribution names are retained. The upstream collection's MIT declaration is evidence, not an independent investigation of every original preset author's rights.
- **Optional BeatDrop:** its BSD engine and our Spout-based helper have identifiable permissive license notices, already present in the archive. The complete preset/texture collection is not cleared. Its general preset notice explicitly identifies noncommercial ShaderToy conversions. Supplying it as an optional download does not remove redistribution obligations.
- **Native dependencies:** FFmpeg, DirectX and Microsoft C++ runtime files are present. The archive does not contain sufficient license/source/redistribution evidence to close their review. This is a packaging/documentation gap, not evidence that these libraries cannot be distributed.

## Artifact identity and evidence

The reviewed archive is `BeatDrop-1.5-private.mmvisualizer`, 1,705,627,966 bytes, SHA256 `72ea39c7051a052205fc3a27cf864270943e1bb49a86c42565e538c002090b56`. It contains **13,476 files** totaling **1,850,576,099 uncompressed bytes**. Its digest matches the trusted catalog compiled into MM. All 21 archived native core-file SHA256 values match that catalog.

- [Machine-readable component evidence](visualizer-inventory.json): archive identity, core hashes, selected preset names/source hashes and extracted FFmpeg configuration strings.
- [Archive file inventory](beatdrop-archive-files.csv): every archived file, category, uncompressed size and ZIP CRC32. CRC32 identifies ZIP entries; it is not a cryptographic hash or a license decision.
- [Evidence directory](evidence): copies of the notices actually supplied with the reviewed components. These are evidence copies, not a finished universal Third-Party Notices document.

The archive was inspected directly with ZIP metadata and selected file reads; installed music, catalogs and production builds were not inspected or modified. The inventory includes all existing archive content, including its historical `bundle.json`; that embedded manifest was not treated as the authoritative file list. Keyword hits in preset bodies were used only as leads, never as automatic license clearance.

## Component inventory

| Component | Exact item/version | Evidence and present status | Work before public distribution |
| --- | --- | --- | --- |
| Butterchurn engine | npm 2.6.7 | MIT; installed LICENSE and package metadata checked. License also present at `node_modules/butterchurn/LICENSE` in test ASAR. | Preserve full notice and attribution in release materials; recheck final release artifact. |
| Selected Butterchurn presets | 12 from butterchurn-presets 2.4.7, precompiled in `milkdropPresets.js` | Upstream collection declares MIT; full notice, original names and source hashes retained in source. Full copyright text found in built renderer. | Retain notice and names. Resolve any conflicting per-preset rights evidence if discovered. This is not the native BeatDrop preset collection. |
| Butterchurn dependency | @babel/runtime 7.28.3 | MIT package metadata and LICENSE retained as evidence. | Ensure applicable bundled runtime/helper notices reach release materials. |
| Butterchurn dependency | ecma-proposal-math-extensions 0.0.2 | Package declares MIT and identifies Rick Waldron; installed package has no standalone LICENSE file. | Obtain matching upstream copyright/license evidence and check which code is embedded in Butterchurn's published bundle. |
| BeatDrop engine | BeatDrop_x64.exe, v1.5 release payload, 1,243,648 bytes | `engine/LICENSE.txt` declares BSD-3-Clause for BeatDrop and MilkDrop2; code exceptions apply. | Preserve both copyrights, conditions and disclaimers; retain exact release provenance. Check any exceptions, including loopback-capture permission, rather than assuming BSD covers all third-party content. |
| BeatDrop presets | 11,723 files, 89,640,404 bytes | `PRESET LICENSE.txt` identifies many ShaderToy conversions as CC BY-NC-SA 3.0; no complete author/license mapping. 128 preset bodies contain rights-related or ShaderToy keywords, which does not establish the total restricted count. | Build a per-preset author/source/license list, obtain any necessary permissions, or distribute a smaller demonstrably cleared collection. Absence of a keyword/license comment is not permission. |
| Textures | 1,699 files, 1,729,409,465 bytes | No collection-wide texture rights grant identified in supplied notices. | Establish origin and redistribution permission for each retained asset or replace/exclude it. Free download availability is not proof of redistribution rights. |
| Spout receiver/helper | receiver.exe, 162,304 bytes; Spout2 revision `2bd42d21cd1825b2fd61224d914c555e59545ab5` | Our helper source is in the repository. Extracted SpoutDX notice is BSD-2-Clause, copyright Lynn Jarvis, supplied as `SPOUT-LICENSE.txt`. | Review notices in all compiled Spout source files, preserve every applicable attribution, and record the helper build recipe/hash. Do not relabel the whole helper solely from one header. |
| FFmpeg shared libraries | avcodec-63.dll, avformat-63.dll, avutil-61.dll, swresample-7.dll, swscale-10.dll | Exact archive hashes recorded. Embedded configuration strings show shared builds without an explicit `--enable-gpl`, `--enable-version3` or `--enable-nonfree` flag. No separate FFmpeg license/source materials identified in archive. | Confirm exact FFmpeg revision and build license; retain applicable LGPL/GPL texts, corresponding source/build details and required replacement/relinking freedoms. Configuration evidence alone is not a final license determination. Obtain matching source provenance from the binary supplier. |
| Legacy DirectX libraries | d3dx9_31.dll and d3dx9_43.dll | Included in BeatDrop's x64 media directory; proprietary Microsoft components, not covered by engine BSD. | Verify original redistributable/EULA, authorized files and deployment conditions. Keep appropriate materials or change dependency deployment if needed. |
| Microsoft C++ runtime | 12 x64 DLLs, 2,675,288 bytes; prepared from runtime 14.52.37025 | Extracted from pinned Microsoft-signed vc_redist.x64.exe; source SHA256 `7aca0477c32519e54d888102ecf02495c8c05f83d61858a73bf75958ddc29835`. Existing notice is informational, not the Microsoft license. | Verify redistribution entitlement under applicable Visual Studio/Build Tools terms, the exact REDIST list and app-local deployment permissions; retain required terms. A valid signature proves publisher identity, not redistribution rights. |
| Documentation and other assets | 13 documentation files plus 20 configuration/other files | Includes authoring documents, HTML/GIF documentation, startup/data resources, generated INIs, metadata and notices. | Review embedded media, fonts and documentation exceptions; do not assume the engine license clears every asset. Generated empty/clean configuration is distinguishable from third-party material. |
| MM preview shell and installer | source under `scripts/beatdropPreview`, `src/main/beatdrop*` and visualizer modules | Our integration code. Engine/presets are separate from base app. | Include any required dependency notices. Confirm the project license and third-party notices describe what is actually distributed. |

## Decisions this inventory does not make

CC BY-NC-SA requires attribution, noncommercial use and share-alike conditions for adaptations; it does not mean all of Music Molecule automatically gets that license. A free app is not automatically sufficient to resolve every noncommercial question. Paid distribution, donations, storefront terms and public/commercial use of rendered visuals need evaluation against the specific works and intended uses.

We have not contacted authors or requested permission. BeatDrop's maintainer can help identify asset provenance and binary source builds, but cannot necessarily grant rights held by individual shader or texture creators. Where evidence remains unclear, obtain clarification from the relevant rights holder or a legal review before publishing those assets.

## Recommended release sequence

1. Finish the included Butterchurn notice/dependency checks; it is the smaller review.
2. Ask BeatDrop's maintainer for a release-specific preset/texture license inventory and exact FFmpeg/DirectX provenance. Prepare a draft inquiry for your review before sending anything.
3. Choose between a curated cleared add-on, obtaining permission for additional content, or leaving the full pack as a private local test. Do not describe all 11,723 presets as BSD or MIT.
4. Resolve the native dependency materials and assemble release Third-Party Notices with source/provenance links.
5. Inspect the final base app and add-on again: notices, license texts, source-delivery obligations, accurate asset list and matching hashes. Repeat relevant checks after changing the pack.

## Primary references

These links explain upstream declarations and conditions; the exact-version local evidence above remains the release baseline.

- [Butterchurn MIT license](https://github.com/jberg/butterchurn/blob/master/LICENSE)
- [Butterchurn-presets MIT license](https://github.com/jberg/butterchurn-presets/blob/master/LICENSE)
- [BeatDrop project and code license](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer)
- [BeatDrop preset permissions guidance](https://officialincubo.github.io/BeatDrop-Music-Visualizer/)
- [Creative Commons BY-NC-SA 3.0 conditions](https://creativecommons.org/licenses/by-nc-sa/3.0/deed.en)
- [Pinned SpoutDX source notice](https://github.com/leadedge/Spout2/blob/2bd42d21cd1825b2fd61224d914c555e59545ab5/SPOUTSDK/SpoutDirectX/SpoutDX/SpoutDX.h)
- [FFmpeg license and compliance guidance](https://ffmpeg.org/legal.html)
- [Microsoft Visual C++ redistribution guidance](https://learn.microsoft.com/en-us/cpp/windows/redistributing-visual-cpp-files)
