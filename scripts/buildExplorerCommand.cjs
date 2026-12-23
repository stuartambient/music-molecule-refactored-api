/* global __dirname */
const process = require('node:process');
const console = require('node:console');
// Compile only first-party shell code against the installed Windows SDK; no downloads.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const types = require('../src/shared/explorerFileTypes.cjs');
function buildExplorerCommand() {
  if (process.platform !== 'win32')
    throw new Error('The Explorer command requires Windows C++ Build Tools.');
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
  const install = result.stdout?.trim();
  if (!install)
    throw new Error(
      'Install Microsoft C++ Build Tools with the Windows SDK to build the Explorer command.'
    );
  const storeBuild = process.argv.includes('--store');
  const output = path.join(
    root,
    storeBuild
      ? 'dist-msix-store/diagnostics/explorer-command'
      : 'dist-msix-test/diagnostics/explorer-command'
  );
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(
    path.join(output, 'file-types.h'),
    'static const wchar_t* fileTypes[] = {' +
      types.extensions.map((ext) => 'L".' + ext + '"').join(',') +
      '};\nstatic const wchar_t* audioFileTypes[] = {' +
      types.audio.map((ext) => 'L".' + ext + '"').join(',') +
      '};\n'
  );
  fs.writeFileSync(
    path.join(output, 'icon.rc'),
    '1 ICON "' + path.join(root, 'build/icon.ico').replaceAll('\\', '/') + '"\n'
  );
  const tests = process.argv.includes('--test');
  const fixtures = path.join(output, 'fixtures');
  if (tests) {
    fs.mkdirSync(path.join(fixtures, 'folder.mp3'), { recursive: true });
    for (const folder of [
      'video-only',
      'empty-folder',
      'playlist-only',
      'nested-audio/Disc 1',
      'nested-video/Disc 1',
      'mixed-folder'
    ])
      fs.mkdirSync(path.join(fixtures, folder), { recursive: true });
    for (const name of [
      'folder.mp3/track.wav',
      'video-only/movie.mkv',
      'playlist-only/set.m3u',
      'nested-audio/Disc 1/track.OPUS',
      'nested-video/Disc 1/movie.mkv',
      'mixed-folder/movie.mkv',
      'mixed-folder/track.flac'
    ])
      fs.writeFileSync(path.join(fixtures, name), 'fixture');
    for (const name of ['one.wav', 'two.FLAC', 'set.m3u8', 'notes.txt'])
      fs.writeFileSync(path.join(fixtures, name), 'fixture');
  }
  const testCommand = tests
    ? 'if errorlevel 1 exit /b 1\r\ncl /nologo /EHsc /std:c++17 /O2 /MT ' +
      (storeBuild ? '/DMM_STORE_BUILD ' : '') +
      '"' +
      path.join(__dirname, 'explorerCommand/test.cpp') +
      '" /Fe:command-test.exe /link shell32.lib ole32.lib uuid.lib user32.lib\r\nif errorlevel 1 exit /b 1\r\ncommand-test.exe "' +
      path.join(output, 'MusicMoleculeExplorer.dll') +
      '" "' +
      fixtures +
      '"\r\n'
    : '';
  const command = path.join(output, 'build.cmd');
  fs.writeFileSync(
    command,
    '@echo off\r\ncall "' +
      path.join(install, 'VC/Auxiliary/Build/vcvars64.bat') +
      '"\r\nif errorlevel 1 exit /b 1\r\ncd /d "' +
      output +
      '"\r\nrc /nologo /fo icon.res icon.rc\r\nif errorlevel 1 exit /b 1\r\ncl /nologo /EHsc /std:c++17 /O2 /MT /LD /guard:cf /sdl ' +
      (storeBuild ? '/DMM_STORE_BUILD ' : '') +
      '/I . "' +
      path.join(__dirname, 'explorerCommand/command.cpp') +
      '" icon.res /Fe:MusicMoleculeExplorer.dll /link /DEF:"' +
      path.join(__dirname, 'explorerCommand/exports.def') +
      '" /DYNAMICBASE /NXCOMPAT ole32.lib shell32.lib shlwapi.lib runtimeobject.lib\r\n' +
      testCommand +
      'exit /b %errorlevel%\r\n'
  );
  const build = spawnSync('cmd.exe', ['/d', '/c', command], {
    stdio: 'inherit',
    windowsHide: true
  });
  if (build.error) throw build.error;
  if (build.status !== 0) throw new Error('Explorer command compilation failed.');
  return path.join(output, 'MusicMoleculeExplorer.dll');
}
module.exports = { buildExplorerCommand };
if (require.main === module) {
  try {
    console.log(buildExplorerCommand());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
