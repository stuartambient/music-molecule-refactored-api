# BeatDrop permissive candidate review — updated 16 December 2026

Runtime follow-up: the active private dev pack contains 35 compatible files from these 40 licensed candidates. Five ports are held out after native stalls. See [compatibility checks and active selection](BEATDROP_CURATED_RUNTIME_TEST.md). These notices retain the complete candidate review history.

The maintainer has now confirmed both outstanding preset grants: the **ten original clock presets are BSD-3-Clause**, including commercial redistribution, and **his Milksplat HLSL conversion changes are MIT OR Apache-2.0**. We choose MIT for the Milksplat originals and adaptations.

That establishes an asset-license basis for a proposed **40-preset first set: 10 clocks plus 30 Milksplat ports with no external texture references found**. Runtime compatibility, notices in the final archive and native dependency redistribution remain to be completed before a complete add-on is ready to ship. Nothing was installed or added to the existing private pack by this review.

The first pass checked 103 candidates on 15 December. This update adds the ten confirmed clocks, for **113 candidate paths: 112 presets and one texture**.

- [Updated file-by-file checklist](beatdrop-permissive-candidates.csv): hashes, license evidence, texture clues and next steps for all 113 candidates.
- [Milksplat 30-file manifest](beatdrop-milksplat-shortlist.json) and [clock 10-file manifest](beatdrop-clock-shortlist.json): exact source hashes and explicit license eligibility, with whole-package shipping approval still false.
- [Proposed credits and full license texts](BEATDROP_CURATED_PRESET_NOTICES.md).
- [Captured maintainer grants](evidence/beatdrop-grants-2026-12-16/maintainer-grants.json), [ten clock hash checks](evidence/beatdrop-grants-2026-12-16/clock-hash-checks.json) and [updated verification summary](evidence/beatdrop-grants-2026-12-16/verification-summary.json).
- Original [15 December hash summary](evidence/beatdrop-permissive-2026-12-15/verification-summary.json), [supplied review](evidence/BeatDrop-upstream-2026-12-15-review.md) and [supplied 149-row CSV](evidence/BeatDrop-upstream-2026-12-15-candidates.csv) are retained as historical evidence.

## Hash results

The supplied inventory describes [BeatDrop commit a3d551d](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/tree/a3d551dd530cefac1081b2e241bc2876e1a899ef/resources/Milkdrop2), which is newer than the v1.5 archive used for our private add-on.

| Comparison | Result |
|---|---:|
| Reviewed snapshot files matching supplied SHA-256 | 113 / 113 |
| Exact SHA-256 matches inside our current private add-on | 8 |
| Same-name add-on files differing only by UTF-8 BOM / line endings | 4 |
| Candidates absent from the audited v1.5 add-on | 101 |

The four different byte hashes belong to nested Fractal Pumpkin2, SnowBall5 and the two mrange presets. Their decoded text matches after BOM and line-ending normalization; the checklist retains their actual, different hashes. These are not recorded as exact byte matches.

The 101 absent candidates are all 90 Milksplat conversions, the ten original clocks and Dark Transit. They cannot be selected out of our old archive: any future curated pack would need to obtain the pinned files and test compatibility with its chosen engine.

The private add-on's whole-archive SHA-256 was recomputed during the 15 December audit:
`72ea39c7051a052205fc3a27cf864270943e1bb49a86c42565e538c002090b56`.
This identifies `dist-test/beatdrop-addons/BeatDrop-1.5-private.mmvisualizer`; it does not establish redistribution rights.

## Candidate decisions

| Group | Count | Verified evidence | Decision / remaining work |
|---|---:|---|---|
| Original BeatDrop clocks | 10 | Explicit maintainer BSD-3-Clause confirmation and matching hashes | Asset license basis established. Retain credits/full BSD notice and test clock-variable/PS4 support on the selected engine. |
| Milksplat, no external texture clues | 30 | Original MIT/Apache licenses and maintainer's conversion grant verified | Asset license basis established; choose MIT. Retain original and adaptation credits/full MIT notice, then runtime-test. |
| Milksplat, named texture references | 60 | Original and conversion code terms established | Hold these presets until exact texture provenance/permissions are established. |
| Yohei Nishitsuji variants | 5 | Bundled MIT comments and original-post links | Original posts were not readable during this review. Obtain the specific copyright/permission notice and conversion/variant terms. |
| czumiu diamond lattice variants | 4 | Bundled CC0 code credits | Confirm exact original and conversion terms; establish rights to `MilkDrop3_003` and `MilkDrop3_025`. |
| mrange variants | 2 | Bundled CC0 comments and specific ShaderToy links | Confirm exact original terms and the scope of the conversion grant. |
| Dark Transit | 1 | Pinned XScreenSaver source records MIT relicensing by permission | Retain the complete applicable original notice and establish terms for IkeC's conversion. |
| Openclipart spiderweb PNG | 1 | Linked GDJ original is covered by Openclipart's CC0 policy | Match this exact colored edit to its source/permission; the linked original is black and white. |

MIT, Apache-2.0 and CC0 can permit commercial redistribution, but a license name in an inventory does not establish that every contribution or accompanying image is covered. [MIT terms](https://opensource.org/license/mit), [Apache-2.0 terms](https://www.apache.org/licenses/LICENSE-2.0), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

### Confirmed clock permission

In [comment 20446290](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/discussions/48#discussioncomment-20446290), the maintainer confirms BSD-3-Clause, including commercial redistribution, for the ten original clock presets listed in the supplied review. We verified the ten files against the pinned inventory hashes and found no external sampler or image-file references. Keep the preset credits and the full [BeatDrop BSD notice](evidence/beatdrop-permissive-2026-12-15/BeatDrop-LICENSE.txt).

This confirms the ten named originals. It is not treated as a blanket grant for third-party mashups, other presets or textures.

### Milksplat: original and conversion grants verified

We retrieved all 90 originals at [Milksplat commit dc87fd6](https://github.com/delphium226/milksplat/tree/dc87fd6a854f544b0a20bfd801055e4850e1e328). Each source's TOML `meta.license` is `MIT OR Apache-2.0`. The actual MIT license states copyright 2026 Milksplat contributors. Both original license texts are preserved in [MIT evidence](evidence/beatdrop-permissive-2026-12-15/Milksplat-LICENSE-MIT.txt) and [Apache evidence](evidence/beatdrop-permissive-2026-12-15/Milksplat-LICENSE-APACHE.txt). [Per-original hashes and metadata](evidence/beatdrop-permissive-2026-12-15/Milksplat-source-checks.json) make this independently checkable.

These are alternative licenses. We choose **MIT for both the original Milksplat material and the maintainer's HLSL adaptation changes**, retaining the upstream copyright and complete MIT permission/disclaimer text. Keep the adaptation credit exactly as supplied: HLSL adaptation for BeatDrop by Incubo_ (2026).

The earlier reply in [comment 20446290](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/discussions/48#discussioncomment-20446290) asked us to leave the Milksplat ports out pending conversion confirmation. The later [comment 20446540](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/discussions/48#discussioncomment-20446540) directly resolves that question: Incubo_ identifies himself as the adapter, confirms he tested the conversions, and makes the conversion changes he holds rights in available under MIT or Apache-2.0, including commercial redistribution. The captured statement retains that scope; no extra permission is inferred for unrelated third-party contributions.

The pinned original source metadata and full license files, plus the explicit adapter grant, now provide the missing license evidence for this selected group. The [introduction commit](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/commit/d7cbbd00eea908d4ae1ff5ceb21ad39b1f927373) and unchanged source credit headers remain part of the provenance record.

Thirty files reference only internal feedback/blur samplers or no samplers. No external sampler, image-file assignment or textured-shape reference was found in that subset. This is static evidence, not a rendering test or proof of all possible engine dependencies. Their names appear below.

The other 60 reference 12 named `milksplat_*` textures. The reviewed tree contains 15 files under that prefix. Milksplat's original repository contains a generator for four original textures, but that does not explain all of the extra BeatDrop files. We have not transferred the original repository's license to all of these images merely because their names start with Milksplat. [Original texture generator](https://github.com/delphium226/milksplat/blob/dc87fd6a854f544b0a20bfd801055e4850e1e328/crates/ms-render/examples/gen_textures.rs).

### Other original-source evidence

- Dark Transit: [pinned XScreenSaver source](https://github.com/Zygo/xscreensaver/blob/906693799e4fb7581436590cf84ecb2d3c9186ba/hacks/glx/glsl/darktransit.glsl) identifies Matt Vianueva and a permission-based MIT relicense dated 8 March 2026. The BeatDrop conversion names IkeC and mentions MIT, but lacks a complete original notice. [Captured header](evidence/beatdrop-permissive-2026-12-15/Dark-Transit-source-header.json).
- Spiderweb: [GDJ original](https://openclipart.org/detail/216903/spider-web-hypnotic) and [Openclipart policy](https://openclipart.org/share) support CC0 for the underlying work. They do not identify the creator/terms for the exact colored PNG in the pack.
- Original X posts and exact ShaderToy pages for the other leads could not be independently read. The bundled comments are retained as leads in the checklist, rather than promoted into verified original grants.
- A preset-generation tool's GPL license is not evidence that all presets made with it are GPL; no such inference was used.

## Next steps for the 40-preset set

1. Assemble a private test selection from the exact pinned bytes in the two manifests. These files are absent from the audited v1.5 archive.
2. Test the 30 Milksplat conversions and ten clocks against the chosen BeatDrop engine. Check required shader and clock variables, rendering, audio response and stability without the unreviewed texture pool.
3. Preserve original preset headers, source links, the upstream Milksplat copyright, the supplied Incubo adaptation credit, and full MIT/BSD license texts. [Proposed notices](BEATDROP_CURATED_PRESET_NOTICES.md) are prepared.
4. Finish the separate [native dependency review](BEATDROP_NATIVE_DEPENDENCIES.md), including exact FFmpeg build/source and DirectX redistribution materials, before publishing the complete add-on.

The former question about Milksplat conversion terms is answered; no repeat request is needed for that grant. Texture sources/permissions remain the open asset question for the other 60 Milksplat presets.

## Ten original clock presets

Asset license basis established under BSD-3-Clause; runtime and final package checks pending.

- BeatDrop.Clock.AlpineMirror.milk
- BeatDrop.Clock.AtlanticHeadland.milk
- BeatDrop.Clock.AuroraOverTheRidge.milk
- BeatDrop.Clock.CedarValley.milk
- BeatDrop.Clock.EmberReverie.milk
- BeatDrop.Clock.LanternTerraces.milk
- BeatDrop.Clock.OrbitalAlmanac.milk
- BeatDrop.Clock.PaintedCanyon.milk
- BeatDrop.Clock.RosewoodAndPorcelain.milk
- BeatDrop.Clock.TidalObservatory.milk

## Proposed 30-preset shortlist

See the JSON manifest for exact hashes and original source links. The original and adaptation license basis is established under MIT; runtime and final package checks are pending.

- Milksplat - Abelian Sandpile.milk
- Milksplat - Bass Tunnel.milk
- Milksplat - Blazar Jet.milk
- Milksplat - Demoscene Plasma.milk
- Milksplat - Double Pendulum.milk
- Milksplat - Flower of Life.milk
- Milksplat - Fourier Epicycles.milk
- Milksplat - Game of Life Garden.milk
- Milksplat - Girih Lattice.milk
- Milksplat - Harmonograph.milk
- Milksplat - Hopf Fibration.milk
- Milksplat - Impossible Geometry.milk
- Milksplat - Julia Morph.milk
- Milksplat - Knot Theory.milk
- Milksplat - Lava Lamp.milk
- Milksplat - Lindenmayer Garden.milk
- Milksplat - Liquid Chrome.milk
- Milksplat - Lorenz Butterfly.milk
- Milksplat - Mandelbrot Dive.milk
- Milksplat - Mercury Metaballs.milk
- Milksplat - Newton Fractal.milk
- Milksplat - Origami Polyhedra.milk
- Milksplat - Pendulum Wave.milk
- Milksplat - Plasma Globe.milk
- Milksplat - Rule 30 Cascade.milk
- Milksplat - Silk Attractor.milk
- Milksplat - Spectrum Mountains.milk
- Milksplat - Spirograph Engine.milk
- Milksplat - Starling Murmuration.milk
- Milksplat - Three Body Problem.milk
