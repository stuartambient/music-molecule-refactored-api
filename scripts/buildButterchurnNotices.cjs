// Build-time notices for the included Butterchurn visualizer, not a whole-app license audit.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const sha = (value) => createHash('sha256').update(value).digest('hex');
const normal = (value) => value.replaceAll('\r\n', '\n').trim() + '\n';
async function generateButterchurnNotices() {
  const selection = require('./butterchurnPresets.json');
  const evidence = JSON.parse(
    fs.readFileSync(path.join(root, 'docs/licensing/butterchurn-preset-selection.json'), 'utf8')
  );
  const published = require('../docs/licensing/evidence/Math-extensions-0.0.2-published-metadata.json');
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
  const component = (name) => {
    const folder = path.join(root, 'node_modules', name);
    const metadata = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const locked = lock.packages['node_modules/' + name];
    if (!locked || locked.version !== metadata.version || metadata.license !== 'MIT')
      throw new Error('Review changed visualizer dependency version/license: ' + name);
    return {
      name,
      version: metadata.version,
      declaredLicense: metadata.license,
      integrity: locked.integrity,
      folder
    };
  };
  const engine = component('butterchurn'),
    babel = component('@babel/runtime'),
    math = component('ecma-proposal-math-extensions');
  if (
    engine.version !== '2.6.7' ||
    math.version !== published.version ||
    math.integrity !== published.dist.integrity
  )
    throw new Error(
      'Review the changed Butterchurn or math-extension source before packaging notices.'
    );
  const compiled = await import(
    pathToFileURL(path.join(root, 'src/renderer/src/utility/milkdropPresets.mjs')).href
  );
  const compiledCredits = compiled.milkdropPresets.map(({ name, sourceSha256 }) => ({
    name,
    sourceSha256
  }));
  const expectedCredits = evidence.presets.map(({ name, sourceSha256 }) => ({
    name,
    sourceSha256
  }));
  if (
    JSON.stringify(compiledCredits) !== JSON.stringify(expectedCredits) ||
    JSON.stringify(selection.presets) !== JSON.stringify(evidence.presets.map((p) => p.name)) ||
    selection.archiveSha256 !== evidence.archiveSha256 ||
    selection.version !== evidence.version
  )
    throw new Error('Preset credits are stale. Regenerate the selected presets before packaging.');
  const read = (file) => normal(fs.readFileSync(file, 'utf8'));
  const engineLicense = read(path.join(engine.folder, 'LICENSE'));
  const presetsLicense = read(
    path.join(root, 'docs/licensing/evidence/Butterchurn-presets-2.4.7-LICENSE.txt')
  );
  const babelLicense = read(path.join(babel.folder, 'LICENSE'));
  for (const text of [engineLicense, presetsLicense, babelLicense])
    if (!text.includes('Permission is hereby granted') || !text.includes('Copyright'))
      throw new Error('Incomplete MIT notice.');
  const mathTerms = engineLicense.slice(engineLicense.indexOf('Permission is hereby granted'));
  const mathAttribution =
    'ecma-proposal-math-extensions ' +
    math.version +
    '\nPackage author: ' +
    published.author.name +
    ' (published package metadata)\nDeclared license: MIT\nPublished source revision: ' +
    published.gitHead +
    '\nSource: https://github.com/rwaldron/proposal-math-extensions/tree/' +
    published.gitHead +
    '\n\nThe published package declares MIT but supplies no standalone LICENSE or copyright notice. The author attribution above is retained as published; no copyright year or additional rights-holder statement has been invented. The standard MIT permission and warranty terms follow.\n\n' +
    mathTerms;
  const credits =
    'Butterchurn preset credits\nCollection: butterchurn-presets ' +
    selection.version +
    ' (declared MIT)\nSource: https://github.com/jberg/butterchurn-presets\nArchive: ' +
    selection.url +
    '\nArchive SHA256: ' +
    selection.archiveSha256 +
    '\n\nMusic Molecule precompiles the selected equations into static JavaScript and normalizes empty equation placeholders for its renderer. Original preset names, author/remix credits and raw-source hashes are retained. These credits identify the selected collection; they do not assert permission for unrelated presets or image packs.\n\n' +
    evidence.presets
      .map((p, i) => i + 1 + '. ' + p.name + '\n   Source SHA256: ' + p.sourceSha256)
      .join('\n\n') +
    '\n';
  const sections = [
    ['Butterchurn ' + engine.version, 'https://github.com/jberg/butterchurn', engineLicense],
    [
      'butterchurn-presets ' + selection.version + ' - selected presets',
      'https://github.com/jberg/butterchurn-presets',
      presetsLicense
    ],
    ['@babel/runtime ' + babel.version, 'https://github.com/babel/babel', babelLicense],
    [
      'ecma-proposal-math-extensions ' + math.version,
      'https://github.com/rwaldron/proposal-math-extensions',
      mathAttribution
    ]
  ];
  const notice =
    'Music Molecule - Butterchurn third-party notices\n\nThese notices cover the included Butterchurn visualizer and selected presets. They are not a complete list of all Music Molecule dependencies and do not cover the optional BeatDrop pack. Original preset credits follow below.\n\n' +
    sections
      .map(([name, url, text]) => name + '\n' + url + '\n' + '-'.repeat(72) + '\n' + text)
      .join('\n') +
    '\n' +
    credits;
  const files = {
    'NOTICE.txt': notice,
    'LICENSE.butterchurn.txt': engineLicense,
    'LICENSE.butterchurn-presets.txt': presetsLicense,
    'LICENSE.babel-runtime.txt': babelLicense,
    'LICENSE.math-extensions.txt': mathAttribution,
    'PRESET-CREDITS.txt': credits
  };
  const publicComponent = ({ folder, ...value }) => value;
  const manifest = {
    scope: 'Butterchurn visualizer only',
    components: [
      publicComponent(engine),
      {
        name: selection.collection,
        version: selection.version,
        declaredLicense: selection.license,
        archiveSha256: selection.archiveSha256
      },
      publicComponent(babel),
      {
        ...publicComponent(math),
        publishedSourceRevision: published.gitHead,
        noticeEvidence:
          'Published MIT declaration and author; no standalone upstream notice supplied'
      }
    ],
    presetCount: evidence.presets.length,
    presets: expectedCredits,
    noticeSha256: Object.fromEntries(Object.entries(files).map(([name, text]) => [name, sha(text)]))
  };
  const destination = path.join(root, 'build/licenses/butterchurn');
  fs.mkdirSync(destination, { recursive: true });
  for (const [name, text] of Object.entries(files))
    fs.writeFileSync(path.join(destination, name), text);
  fs.writeFileSync(
    path.join(destination, 'components.json'),
    JSON.stringify(manifest, null, 2) + '\n'
  );
  return destination;
}
function verifyButterchurnNotices(resources) {
  const folder = path.join(resources, 'licenses/butterchurn');
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'components.json'), 'utf8'));
  for (const [name, expected] of Object.entries(manifest.noticeSha256)) {
    if (path.basename(name) !== name || sha(fs.readFileSync(path.join(folder, name))) !== expected)
      throw new Error('Missing or changed packaged Butterchurn notice: ' + name);
  }
  const current = require('./butterchurnPresets.json');
  if (JSON.stringify(manifest.presets.map((p) => p.name)) !== JSON.stringify(current.presets))
    throw new Error('Packaged Butterchurn preset credits are stale.');
  return manifest;
}
module.exports = async () => {
  await generateButterchurnNotices();
};
module.exports.generateButterchurnNotices = generateButterchurnNotices;
module.exports.verifyButterchurnNotices = verifyButterchurnNotices;
if (require.main === module)
  generateButterchurnNotices()
    .then((folder) => console.log('Butterchurn notices ready: ' + folder))
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    });
