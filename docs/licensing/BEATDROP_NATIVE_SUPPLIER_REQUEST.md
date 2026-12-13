# Posted request: BeatDrop 1.5 native dependency provenance

The user confirmed posting this request on 13 December 2026. The new issue URL has not been recorded here. This asks about native binaries, separately from the existing preset/texture discussion.

I am preparing redistribution notices for an optional BeatDrop add-on to Music Molecule. Could you provide the source/build records for the x64 FFmpeg libraries shipped in `BeatDrop.v1.5.Portable.zip` (asset SHA-256 `d56dcdc6bccdebcee0ef83da05d37f52d41280ef5a6d12b54ccc51c5d857fee1`)?

The DLLs report FFmpeg 9.0.2 and LGPL 2.1 or later; I have their complete exported configuration strings. The checked-in vcpkg baseline is `07f4812200df3d3c931c0c8a6081d3b21fe2bf9f`, but the workflow updates the baseline, so I cannot establish the exact source/patch set from that alone.

It would help to have:

1. The exact FFmpeg source revision/archive and all local or vcpkg patches used for those release DLLs, including confirmation if there were no further edits.
2. The resolved vcpkg baseline/tool version, installed manifest/status (or ABI/build records), configure/build instructions, MSVC toolset version and generated configuration/build log. The `share/ffmpeg/copyright` file from that build would also help.
3. The original authorized source package and applicable redistribution/EULA materials for `d3dx9_31.dll` and `d3dx9_43.dll`. Is `_31` essential for supported presets, or can it be omitted in a supported build? The modern Microsoft D3DX NuGet package explicitly excludes it.

I have verified the FFmpeg 9.0.2 base source against the checked-in recipe's SHA-512 and collected its patches, but would like to confirm they actually correspond to the distributed DLLs before publishing source materials. Thank you.
