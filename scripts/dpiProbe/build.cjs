const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const asar = require('@electron/asar');
const { sdkTool, publisher } = require('../msixTestConfig.cjs');
const root = path.resolve(__dirname, '../..');
const v2 = process.argv.includes('--per-monitor-v2');
const output = path.join(root, v2 ? 'dist-msix-test/dpi-probe-v2' : 'dist-msix-test/dpi-probe');
const version = v2 ? '1.0.1.0' : '1.0.0.0';
const identity = 'MusicMolecule.DpiProbe';
const electronVersion = require('electron/package.json').version;
if (process.platform !== 'win32') throw new Error('This probe targets the Windows MSIX certification kit.');
if (electronVersion !== '37.4.0') throw new Error('Comparison baseline requires Electron 37.4.0; do not silently upgrade it.');
const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
const makeappx = sdkTool('makeappx.exe');
const makepri = sdkTool('makepri.exe');
const signtool = sdkTool('signtool.exe');
const baselineSigning = JSON.parse(fs.readFileSync(path.join(root, 'dist-msix-test/signing-info.json'), 'utf8').replace(/^\uFEFF/, ''));
function run(executable, args, options = {}) {
  const result = spawnSync(executable, args, { cwd: root, windowsHide: true, stdio: 'inherit', env: { ...process.env, MM_DPI_PROBE_VARIANT: v2 ? 'v2' : 'baseline' }, ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(executable)} failed: ${result.status}`);
}
fs.mkdirSync(output, { recursive: true });
// A developer's installed Electron resources may contain leftovers from old runs.
// Stage only the known runtime files; never copy that resources directory.
const runtimeSource = path.join(root, 'node_modules/electron/dist');
const runtime = path.join(output, 'electron-runtime');
fs.mkdirSync(runtime, { recursive: true });
for (const file of [
  'electron.exe', 'chrome_100_percent.pak', 'chrome_200_percent.pak', 'd3dcompiler_47.dll',
  'ffmpeg.dll', 'icudtl.dat', 'libEGL.dll', 'libGLESv2.dll', 'resources.pak',
  'snapshot_blob.bin', 'v8_context_snapshot.bin', 'vk_swiftshader.dll',
  'vk_swiftshader_icd.json', 'vulkan-1.dll', 'LICENSE', 'LICENSES.chromium.html'
]) {
  if (fs.existsSync(path.join(runtimeSource, file)))
    fs.copyFileSync(path.join(runtimeSource, file), path.join(runtime, file));
}
fs.mkdirSync(path.join(runtime, 'locales'), { recursive: true });
for (const file of fs.readdirSync(path.join(runtimeSource, 'locales')))
  if (/^[a-z]{2,3}(?:-[a-zA-Z]{2,4})?\.pak$/.test(file))
    fs.copyFileSync(path.join(runtimeSource, 'locales', file), path.join(runtime, 'locales', file));
fs.mkdirSync(path.join(runtime, 'resources'), { recursive: true });
assert.deepEqual(fs.readdirSync(path.join(runtime, 'resources')), [], 'Clean runtime resources must be empty.');
run(process.execPath, [path.join(root, 'node_modules/electron-builder/cli.js'), '--win', '--x64', '--dir', '--config', path.join(__dirname, 'builder.cjs'), '--publish', 'never']);
const payload = path.join(output, 'win-unpacked');
if (v2) {
  const executable = path.join(payload, 'mm-dpi-probe.exe');
  const mt = sdkTool('mt.exe');
  const originalManifest = path.join(output, 'executable-before.manifest.xml');
  const v2Manifest = path.join(output, 'executable-v2.manifest.xml');
  const verifiedManifest = path.join(output, 'executable-after.manifest.xml');
  run(mt, ['-nologo', '-inputresource:' + executable + ';#1', '-out:' + originalManifest]);
  const original = fs.readFileSync(originalManifest, 'utf8');
  assert(!original.includes('<dpiAwareness'), 'Do not overwrite an existing modern DPI declaration.');
  const legacy = /<dpiAware\b[^>]*>true\/pm<\/dpiAware>/g;
  assert.equal((original.match(legacy) || []).length, 1, 'Expected baseline true/pm declaration.');
  const modern = '<dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>';
  fs.writeFileSync(v2Manifest, original.replace(legacy, (match) => match + modern));
  // Preserve the baseline manifest structure; verify embedding by extraction and runtime measurement.
  run(mt, ['-nologo', '-manifest', v2Manifest, '-outputresource:' + executable + ';#1']);
  run(mt, ['-nologo', '-inputresource:' + executable + ';#1', '-out:' + verifiedManifest]);
  const verified = fs.readFileSync(verifiedManifest, 'utf8');
  assert(verified.includes('PerMonitorV2, PerMonitor'));
  assert.equal((verified.match(legacy) || []).length, 1);
}

const archive = path.join(payload, 'resources/app.asar');
assert.deepEqual(fs.readdirSync(path.join(payload, 'resources')), ['app.asar'], 'Probe must not contain catalog, preferences, backup or other extra resources.');
assert.deepEqual(asar.listPackage(archive).map((name) => name.replaceAll('\\', '/')).sort(), ['/index.html', '/main.cjs', '/package.json']);
const smokeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-dpi-probe-smoke-'));
try {
  const env = { ...process.env, MM_DPI_PROBE_PROFILE: path.join(smokeRoot, 'profile') };
  delete env.ELECTRON_RUN_AS_NODE;
  const diagnostic = path.join(smokeRoot, 'diagnostic.json');
  run(path.join(payload, 'mm-dpi-probe.exe'), ['--smoke-test', `--diagnostic-output=${diagnostic}`], { env, timeout: 30000 });
  const result = JSON.parse(fs.readFileSync(diagnostic, 'utf8'));
  assert.equal(result.electron, electronVersion);
  assert.equal(result.packaged, true);
  assert.equal(result.sandbox, true);
  assert.equal(result.contextIsolation, true);
  assert.equal(result.nodeIntegration, false);
  assert.equal(result.profile, env.MM_DPI_PROBE_PROFILE);
  fs.writeFileSync(path.join(output, 'smoke-result.json'), JSON.stringify(result, null, 2));
} finally {
  assert.equal(path.dirname(smokeRoot), os.tmpdir());
  assert(path.basename(smokeRoot).startsWith('mm-dpi-probe-smoke-'));
  fs.rmSync(smokeRoot, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
run(powershell, ['-NoProfile', '-NonInteractive', '-File', path.join(root, 'scripts/msixTestTools.ps1'), '-Action', 'Assets', '-SourceIcon', path.join(root, 'build/icon.png'), '-AssetsDirectory', path.join(payload, 'MsixAssets')]);
fs.writeFileSync(path.join(payload, 'AppxManifest.xml'), `<?xml version="1.0" encoding="utf-8"?>
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10" xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10" xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities" IgnorableNamespaces="uap rescap">
<Identity Name="${identity}" Publisher="${publisher}" Version="${version}" ProcessorArchitecture="x64" />
<Properties><DisplayName>MM DPI Probe</DisplayName><PublisherDisplayName>Music Molecule Test</PublisherDisplayName><Description>Minimal Electron DPI certification comparison</Description><Logo>MsixAssets\\StoreLogo.png</Logo></Properties>
<Resources><Resource Language="en-us" /></Resources>
<Dependencies><TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.19045.0" /></Dependencies>
<Applications><Application Id="DpiProbe" Executable="mm-dpi-probe.exe" EntryPoint="Windows.FullTrustApplication"><uap:VisualElements DisplayName="MM DPI Probe" Description="Minimal Electron DPI certification comparison" BackgroundColor="transparent" Square150x150Logo="MsixAssets\\Square150x150Logo.png" Square44x44Logo="MsixAssets\\Square44x44Logo.png" /></Application></Applications>
<Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>`);
const priConfig = path.join(output, 'priconfig.xml');
run(makepri, ['createconfig', '/cf', priConfig, '/dq', 'en-US', '/o']);
run(makepri, ['new', '/pr', payload, '/cf', priConfig, '/mn', path.join(payload, 'AppxManifest.xml'), '/of', path.join(payload, 'resources.pri'), '/o']);
const packageFile = path.join(output, `mm-dpi-probe-${version}-x64.msix`);
run(makeappx, ['pack', '/d', payload, '/p', packageFile, '/o']);
run(powershell, ['-NoProfile', '-NonInteractive', '-File', path.join(root, 'scripts/msixTestTools.ps1'), '-Action', 'Sign', '-Package', packageFile, '-SignTool', signtool, '-OutputDirectory', output]);
const signed = JSON.parse(fs.readFileSync(path.join(output, 'signing-info.json'), 'utf8').replace(/^\uFEFF/, ''));
assert.equal(signed.thumbprint, baselineSigning.thumbprint, 'Probe must use the existing MM test certificate.');
fs.writeFileSync(path.join(output, 'package-info.json'), JSON.stringify({ identity, publisher, version, electronVersion, dpiDeclaration: v2 ? 'PerMonitorV2, PerMonitor' : 'true/pm', package: packageFile, sha256: createHash('sha256').update(fs.readFileSync(packageFile)).digest('hex'), certificateThumbprint: signed.thumbprint, signed: true, dataProfile: '%APPDATA%/MM DPI Probe' }, null, 2));
console.log('Isolated DPI probe built, smoke-checked and signed:', packageFile);
