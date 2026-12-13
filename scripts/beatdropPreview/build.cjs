// Windows-only experimental build; downloaded SDK and outputs stay ignored.
const fs = require('node:fs'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const revision = '2bd42d21cd1825b2fd61224d914c555e59545ab5';
const sdk = path.resolve(__dirname, '../../dist-msix-test/diagnostics/spout-sdk');
const gl = [
  'SpoutCommon.h',
  'SpoutCopy.h',
  'SpoutCopy.cpp',
  'SpoutDirectX.h',
  'SpoutDirectX.cpp',
  'SpoutFrameCount.h',
  'SpoutFrameCount.cpp',
  'SpoutSenderNames.h',
  'SpoutSenderNames.cpp',
  'SpoutSharedMemory.h',
  'SpoutSharedMemory.cpp',
  'SpoutUtils.h',
  'SpoutUtils.cpp',
  'SpoutGLextensions.h',
  'SpoutGLextensions.cpp'
];
(async () => {
  if (process.platform !== 'win32')
    throw new Error('The embedded BeatDrop prototype currently requires Windows.');
  fs.mkdirSync(sdk, { recursive: true });
  for (const name of [...gl, 'SpoutDX.h', 'SpoutDX.cpp']) {
    const destination = path.join(sdk, name);
    if (fs.existsSync(destination)) continue;
    const directory = gl.includes(name) ? 'SpoutGL' : 'SpoutDirectX/SpoutDX';
    const response = await fetch(
      `https://raw.githubusercontent.com/leadedge/Spout2/${revision}/SPOUTSDK/${directory}/${name}`
    );
    if (!response.ok) throw new Error(`Spout SDK download failed: ${name} (${response.status})`);
    fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
  }
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)',
    'Microsoft Visual Studio/Installer/vswhere.exe'
  );
  const result = spawnSync(
    vswhere,
    [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.VisualStudio.Component.VC.Tools.x86.x64',
      '-property',
      'installationPath'
    ],
    { encoding: 'utf8', windowsHide: true }
  );
  const installation = result.stdout?.trim();
  if (!installation) throw new Error('Microsoft C++ Build Tools were not found.');
  const environment = path.join(installation, 'VC/Auxiliary/Build/vcvars64.bat');
  const sources = ['SpoutDX.cpp', ...gl.filter((name) => name.endsWith('.cpp'))]
    .map((name) => `"${name}"`)
    .join(' ');
  const output = process.argv.includes('--performance-binary')
    ? 'receiver-perf.exe'
    : 'receiver.exe';
  const command = path.join(sdk, 'build-preview.cmd');
  fs.writeFileSync(
    command,
    `@echo off\r\ncall "${environment}"\r\nif errorlevel 1 exit /b 1\r\ncd /d "${sdk}"\r\ncl /nologo /EHsc /std:c++17 /O2 /MD /D NOMINMAX /I . "${path.join(__dirname, 'receiver.cpp')}" ${sources} /Fe:${output} /link /MANIFEST:EMBED d3d11.lib dxgi.lib d3dcompiler.lib winmm.lib shlwapi.lib shell32.lib version.lib opengl32.lib glu32.lib user32.lib advapi32.lib gdi32.lib dwmapi.lib\r\nexit /b %errorlevel%\r\n`
  );
  const build = spawnSync('cmd.exe', ['/d', '/c', command], {
    stdio: 'inherit',
    windowsHide: true
  });
  if (build.error) throw build.error;
  process.exitCode = build.status ?? 1;
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
