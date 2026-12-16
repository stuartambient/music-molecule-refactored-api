# BeatDrop asset redistribution review

Reviewed on 15 December 2026 for the Music Molecule add-on. The inventory covers the 12,180 preset files and 1,002 texture files tracked in `resources/Milkdrop2` at commit `a3d551dd530cefac1081b2e241bc2876e1a899ef`. Both build workflows use that directory as the source for `BeatDrop Resources`. For a particular release ZIP, match its files against the SHA-256 column before relying on an entry. [Primary workflow](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/blob/a3d551dd530cefac1081b2e241bc2876e1a899ef/.github/workflows/build.yml) · [Alternate workflow](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/blob/a3d551dd530cefac1081b2e241bc2876e1a899ef/.github/workflows/build_alt.yml)

## Smallest collection to document for commercial redistribution

The ten presets below are credited to Incubo_ / Se7enSlasher in the BeatDrop project history. Each was introduced as part of the project's original preset work, and the source scan found no external texture sampler or embedded image references. The project's BSD-3-Clause notice covers its code, examples and graphics, with exceptions. An explicit asset-level notice naming these files would confirm the intended grant for redistribution. Once confirmed, include the BSD copyright notice, conditions and disclaimer with the add-on. [BeatDrop licensing notice](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/blob/master/APPLICABLE%20LICENSES.md) · [BSD-3-Clause](https://opensource.org/license/bsd-3-clause) · [Original clock commits](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/commit/4d86bfc60ab6b1631b06105d85ed4a104ae140a3) and [additional clock presets](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/commit/63d9916b8089e888793b90d451b3ec3d3183b497)

| Bundled preset filename | Project credit | License to confirm for this file |
|---|---|---|
| `BeatDrop.Clock.AlpineMirror.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.AtlanticHeadland.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.AuroraOverTheRidge.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.CedarValley.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.EmberReverie.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.LanternTerraces.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.OrbitalAlmanac.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.PaintedCanyon.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.RosewoodAndPorcelain.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |
| `BeatDrop.Clock.TidalObservatory.milk` | Incubo_ / Se7enSlasher | BSD-3-Clause |

The 35 original BeatDrop equalizers added in the same project history are also listed in the candidate CSV. Their random texture samplers need a separately documented texture pool for a commercial package. `BeatDrop.Clock.FutureNeon.milk` was introduced separately and needs its own provenance check. [Equalizer commit](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/commit/63d9916b8089e888793b90d451b3ec3d3183b497) · [Texture sampler documentation](https://milkdrop.org/resources/preset-authoring)

## Third-party leads

| Bundled asset | Original credit and license evidence | Before shipping the bundled file |
|---|---|---|
| `Milksplat - *.milk` (90 files) | Milksplat contributors. Each port credits the original by name and cites MIT or Apache-2.0 and a pinned source path. [MIT](https://opensource.org/license/mit) · [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) | The pinned upstream snapshot could not be opened during this review. Obtain the upstream notices, confirm the HLSL adapter's terms, and document the textures each preset uses. The 15 `milksplat_*` textures need their own provenance. |
| `diatribes + IkeC - Dark Transit.milk` | Matt Vianueva (diatribes), with an upstream contribution credited to FabriceNeyret2. XScreenSaver’s source records a permission-based MIT relicense. IkeC is credited on the bundled port. [Upstream shader and relicense notice](https://fossies.org/linux/xscreensaver/hacks/glx/glsl/darktransit.glsl) · [MIT](https://opensource.org/license/mit) | Confirm the terms for IkeC’s specific port and retain the original notices. |
| `mrange - MilkDrop2077 - Another windows terminal shader.milk` and `flaming experiment1d.milk` | mrange. Bundled shader comments say CC0. [Terminal shader](https://www.shadertoy.com/view/DdSGzy) · [Flaming Experiment](https://www.shadertoy.com/view/wX33zX) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | The exact ShaderToy pages could not be opened during this review. Confirm the original terms and the converted preset’s terms. |
| `czumiu - MilkDrop2077 - diamond lattice2*.milk` (4 files) | czumiu. Bundled comments credit the shader code as CC0. [Shader catalog](https://godotoy.com/shaders) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Confirm the exact original license, conversion terms, and the provenance of the two referenced `MilkDrop3_*` textures. |
| Yohei Nishitsuji conversions with MIT notices (5 paths) | Yohei Nishitsuji. The CSV records source posts, variant filenames and bundled port credits, including Martin where named. [MIT](https://opensource.org/license/mit) | Confirm the license on the specific original posts, the full copyright notice, and each port’s terms. |
| `DeepField_Symbols_SpiderWebHypnotic_OCA_CC0.png` | Gordon Dylan Johnson (GDJ). Openclipart releases the upstream work under CC0. [Original artwork](https://openclipart.org/detail/216903/spider-web-hypnotic) · [Openclipart license policy](https://openclipart.org/share) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | The bundled image is colored. Confirm the exact original color variant or the rights to the bundled edit. |
| `DeepField_Figures_NASAAstronaut_NASA_PUBD.png` | NASA / STS-41B crew for the underlying photo. [NASA image](https://science.nasa.gov/image-article/apod-2026-february-15-to-fly-free-in-space/) · [NASA media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/) | Confirm the bundled cutout and outline editor’s terms, and check NASA’s guidelines for identifiable people and insignia. |

No exact bundled texture received a commercial redistribution determination in this review. The inventory identifies seven preset files with explicit noncommercial markers and another 112 with ShaderToy source links and unresolved terms. Those counts reflect the evidence found, so additional noncommercial presets may be present. The general bundle notice identifies CC BY-NC-SA 3.0 for many ShaderToy conversions. [BeatDrop preset license notice](https://github.com/OfficialIncubo/BeatDrop-Music-Visualizer/blob/master/PRESET%20LICENSE.md) · [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/)

### NeonAngel’s DeepField collection

NeonAngel curated the 2023 DeepField collection, which includes presets and images. The release post and YouTube channel document the collection and showcase its visuals. For redistribution, match each bundled file to its original source, credit the original creator and any documented edits, and verify the terms for that specific version. The release post does not state a collection-wide commercial redistribution license. [DeepField release post](https://www.reddit.com/r/milkdrop/comments/14i4mqm/deepfield_1000_preset_collection_2023/) · [NeonAngel’s YouTube channel](https://www.youtube.com/@neonangelmilkdrop499/videos)

## Using the CSV files

- `BeatDrop-commercial-redistribution-candidates.csv` lists the original BeatDrop candidates and the third-party leads with evidence of a permissive upstream work. It records authors where established, license and source links, exact filenames, and what still needs confirmation.
- `BeatDrop-bundled-asset-inventory.csv` lists every tracked file in scope. An unverified entry means the local scan and source review did not establish redistribution permission. The sampler column is a source-code clue and may include unused samplers or omit dependencies expressed in other ways.
