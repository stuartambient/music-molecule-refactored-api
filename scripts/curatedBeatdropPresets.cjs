const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const snapshot = 'a3d551dd530cefac1081b2e241bc2876e1a899ef';
const count = selection().length;
const stage = path.join(root, `out-test/beatdrop-reviewed-${count}-assets`);
const selectionId = `curated-${count}-2026-12-16`;
const archiveName = `BeatDrop-1.5-curated-${count}-private.mmvisualizer`;
const version = `1.5-curated-${count}`;
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function selection() {
  const clocks = JSON.parse(
    fs.readFileSync(path.join(root, 'docs/licensing/beatdrop-clock-shortlist.json'))
  );
  const milksplat = JSON.parse(
    fs.readFileSync(path.join(root, 'docs/licensing/beatdrop-milksplat-shortlist.json'))
  );
  if (clocks.presets.length !== 10 || milksplat.presets.length !== 30)
    throw new Error('Expected the reviewed ten clocks and thirty Milksplat ports.');
  const presets = [
    ...clocks.presets.map((p) => ({ ...p, license: 'BSD-3-Clause' })),
    ...milksplat.presets.map((p) => ({ ...p, license: 'MIT' }))
  ];
  for (const preset of presets) {
    if (
      !preset.assetLicenseEligible ||
      !/^presets\/[^/\\]+\.milk$/.test(preset.path) ||
      !/^[a-f0-9]{64}$/.test(preset.sha256)
    )
      throw new Error('Unreviewed preset: ' + preset.path);
    preset.sourceUrl =
      'https://raw.githubusercontent.com/OfficialIncubo/BeatDrop-Music-Visualizer/' +
      snapshot +
      '/resources/Milkdrop2/' +
      preset.path.split('/').map(encodeURIComponent).join('/');
  }
  if (new Set(presets.map((p) => p.path.toLowerCase())).size !== 40)
    throw new Error('Preset selection contains duplicates.');
  const runtime = JSON.parse(
    fs.readFileSync(path.join(root, 'docs/licensing/beatdrop-runtime-selection.json'))
  );
  const excluded = new Set(runtime.excluded.map((p) => p.path));
  if (
    excluded.size !== runtime.excluded.length ||
    [...excluded].some((name) => !presets.some((p) => p.path === name))
  )
    throw new Error('Runtime exclusions must name unique reviewed presets.');
  return presets.filter((p) => !excluded.has(p.path));
}
function files(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error('Unexpected link in curated staging: ' + file);
    return entry.isDirectory() ? files(file) : [file];
  });
}
function verify(engine, presets = selection()) {
  const actual = files(path.join(engine, 'BeatDrop Resources/presets'));
  if (actual.length !== presets.length)
    throw new Error(`Curated pack must contain exactly ${presets.length} selected presets.`);
  const allowed = new Map(presets.map((p) => [p.path.replaceAll('/', path.sep), p]));
  for (const file of actual) {
    const key = path.relative(path.join(engine, 'BeatDrop Resources'), file);
    const preset = allowed.get(key);
    if (!preset || hash(fs.readFileSync(file)) !== preset.sha256)
      throw new Error('Unexpected or changed preset: ' + file);
  }
  const allPresetFiles = files(engine).filter((file) => /\.milk$/i.test(file));
  if (allPresetFiles.length !== presets.length)
    throw new Error('Unexpected additional preset outside the selected preset directory.');
  if (files(path.join(engine, 'BeatDrop Resources/textures')).length)
    throw new Error('Curated pack must not contain the unreviewed texture pool.');
  if (files(path.join(engine, 'BeatDrop Resources/startuppreset')).length)
    throw new Error('Only selected presets may be included; startup uses a selected preset.');
  for (const name of [
    'PRESET-CREDITS.txt',
    'licenses/Milksplat-MIT.txt',
    'licenses/BeatDrop-BSD3.txt',
    'licenses/maintainer-grants.json'
  ])
    if (!fs.existsSync(path.join(engine, name))) throw new Error('Missing preset notice: ' + name);
  return presets;
}
async function populate(engine) {
  const presets = selection(),
    resources = path.join(engine, 'BeatDrop Resources');
  for (const name of ['presets', 'textures', 'startuppreset', 'docs'])
    fs.mkdirSync(path.join(resources, name), { recursive: true });
  const cache = path.join(root, 'dist-test/licensing/beatdrop-asset-review/snapshot');
  for (const preset of presets) {
    const source = path.join(cache, preset.path);
    let data = fs.existsSync(source) ? fs.readFileSync(source) : null;
    if (!data || hash(data) !== preset.sha256) {
      const response = await fetch(preset.sourceUrl, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error('Could not retrieve pinned preset: ' + response.status);
      data = Buffer.from(await response.arrayBuffer());
      if (hash(data) !== preset.sha256)
        throw new Error('Downloaded preset hash mismatch: ' + preset.path);
      fs.mkdirSync(path.dirname(source), { recursive: true });
      fs.writeFileSync(source, data);
    }
    const destination = path.join(resources, preset.path);
    if (!fs.existsSync(destination) || hash(fs.readFileSync(destination)) !== preset.sha256)
      fs.writeFileSync(destination, data);
  }
  const evidence = path.join(root, 'docs/licensing/evidence');
  fs.mkdirSync(path.join(engine, 'licenses'), { recursive: true });
  for (const [from, to] of [
    ['beatdrop-permissive-2026-12-15/Milksplat-LICENSE-MIT.txt', 'Milksplat-MIT.txt'],
    ['beatdrop-permissive-2026-12-15/BeatDrop-LICENSE.txt', 'BeatDrop-BSD3.txt'],
    ['beatdrop-grants-2026-12-16/maintainer-grants.json', 'maintainer-grants.json']
  ])
    fs.copyFileSync(path.join(evidence, from), path.join(engine, 'licenses', to));
  const credits = [
    'Music Molecule - curated BeatDrop private compatibility pack',
    `${presets.length} selectable presets: ${presets.filter((p) => p.license === 'BSD-3-Clause').length} original BeatDrop clocks and ${presets.filter((p) => p.license === 'MIT').length} Milksplat HLSL ports.`,
    'Milksplat originals and adaptations: MIT chosen.',
    'Copyright (c) 2026 Milksplat contributors',
    'HLSL adaptation for BeatDrop by Incubo_ (2026)',
    'Original BeatDrop clocks by Incubo_ / Se7enSlasher: BSD-3-Clause.',
    'See licenses/ for complete notices and the maintainer grants.',
    'Native FFmpeg/DirectX/runtime redistribution review remains pending.',
    '',
    ...presets.flatMap((p) => [p.path + ' | ' + p.license, 'SHA256: ' + p.sha256, p.sourceUrl, ''])
  ].join('\n');
  fs.writeFileSync(path.join(engine, 'PRESET-CREDITS.txt'), credits);
  fs.writeFileSync(
    path.join(engine, 'PRESET-SELECTION.json'),
    JSON.stringify(
      {
        format: 1,
        selection: selectionId,
        privateTestOnly: true,
        snapshot,
        textures: [],
        presets: presets.map(({ path, sha256, sourceUrl, license }) => ({
          path,
          sha256,
          sourceUrl,
          license
        }))
      },
      null,
      2
    ) + '\n'
  );
  verify(engine);
}
module.exports = {
  stage,
  archiveName,
  version,
  selectionId,
  count,
  selection,
  verify,
  populate,
  files
};
