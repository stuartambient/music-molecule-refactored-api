# Curated BeatDrop private test pack

Tested 16 December 2026 with BeatDrop 1.5 x64 and Electron 37.4.0 on this Windows development machine. The 40 licensed candidates were checked against pinned source hashes. The active selection contains **35 presets: ten clocks and 25 Milksplat ports**, with no external texture pool.

## Compatibility exclusions

Five licensed candidates are held out: Abelian Sandpile, Blazar Jet, Origami Polyhedra, Rule 30 Cascade and Spectrum Mountains. Each failed an isolated cold-start native check. The engine stopped responding; complex shader compilation may be involved. This is a compatibility result for this build/machine, not a claim that these files fail everywhere. Their original source files and license evidence remain in the review cache/manifests. [Runtime exclusions](beatdrop-runtime-selection.json) are separate from license eligibility.

## Checks and limits

- Native red/blue fixtures verified actual selected pixels and caught an A/B preset cursor mismatch. Both owned slots now receive the selected preset before advancing; original files remain unchanged.
- Included presets were exercised through the native engine and Electron shared-image bridge. Screenshots and sampled pixels were inspected; advancing frame counters alone did not establish a changed preset. Ambiguous selections were retried in fresh sessions with 20-second observation periods.
- [Included-preset results](beatdrop-runtime-results.json) link the exact selected source hashes to local test artifacts. These are short local compatibility checks, not long-session or clean-machine certification.
- Exact-byte allowlisting rejects altered/substituted files, extra startup presets and external textures. Full MIT/BSD notices, original credits and maintainer grants are included.
- Installation tests cover trusted hashes, native binary integrity, failed/cancelled replacements, ZIP paths and atomic promotion. Native binaries are unchanged from the former private pack.

Auto starts off. Native FFmpeg/DirectX/Microsoft-runtime release review remains open.

## Dev testing and rollback

The worktree dev installation uses its per-checkout development-visualizers directory. The previous full version and its pointer backup before-curated-2026-12-16.json are retained there for rollback. Restart the worktree dev app after updating the trust catalog, then open Visualizer → BeatDrop. The picker should show **35 presets**. Production dist, catalogs and installed MSIX were not changed.

The existing preparation/add-on build scripts now reproduce this selection. Current archive: dist-test/beatdrop-addons/BeatDrop-1.5-curated-35-private.mmvisualizer (12,833,024 bytes). SHA256: 662975a8df5da541beeaa9db27b240e8fe14cae93c21a700e5460a4798e5d6ce. The archive includes full credits and license texts.
