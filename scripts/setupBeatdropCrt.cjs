// Extract Microsoft's signed redistributable. Never execute its installer.
const fs = require('node:fs'),
  path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..'),
  archive = path.join(root, 'out-test/vc_redist.x64.exe');
const expected = '7aca0477c32519e54d888102ecf02495c8c05f83d61858a73bf75958ddc29835';
const source = 'https://aka.ms/vc14/vc_redist.x64.exe';
(async () => {
  if (!fs.existsSync(archive)) {
    const response = await fetch(source);
    if (!response.ok) throw new Error('Microsoft runtime download failed: ' + response.status);
    fs.mkdirSync(path.dirname(archive), { recursive: true });
    fs.writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  }
  const data = fs.readFileSync(archive);
  if (createHash('sha256').update(data).digest('hex') !== expected)
    throw new Error(
      'Microsoft runtime differs from the tested version. Review the new release before updating the pinned SHA256.'
    );
  const fileLiteral = archive.replaceAll("'", "''");
  const signatureEnv = { ...process.env };
  delete signatureEnv.PSModulePath;
  const signature = spawnSync(
    path.join(
      process.env.SystemRoot || 'C:/Windows',
      'System32/WindowsPowerShell/v1.0/powershell.exe'
    ),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `$s=Get-AuthenticodeSignature -LiteralPath '${fileLiteral}'; if($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notlike '*Microsoft Corporation*'){exit 1}`
    ],
    { windowsHide: true, env: signatureEnv }
  );
  if (signature.status !== 0)
    throw new Error(
      'Microsoft runtime signature validation failed: ' +
        (signature.error?.message || signature.stderr?.toString() || signature.status)
    );
  const work = path.join(root, 'out-test/beatdrop-crt-work'),
    output = path.join(root, 'out-test/beatdrop-crt');
  fs.mkdirSync(work, { recursive: true });
  fs.mkdirSync(output, { recursive: true });
  const cabinets = [];
  for (let at = data.indexOf('MSCF'); at >= 0; at = data.indexOf('MSCF', at + 1)) {
    const size = data.readUInt32LE(at + 8);
    if (size < 36 || at + size > data.length) continue;
    const file = path.join(work, `container-${cabinets.length}.cab`),
      directory = file + '-files';
    fs.writeFileSync(file, data.subarray(at, at + size));
    extract(file, directory);
    cabinets.push({ directory, size });
  }
  const ux = cabinets.find((c) => fs.existsSync(path.join(c.directory, '0')));
  const payload = cabinets.sort((a, b) => b.size - a.size)[0];
  if (!ux || !payload) throw new Error('Unsupported Microsoft runtime archive layout.');
  const manifest = fs.readFileSync(path.join(ux.directory, '0'), 'utf8');
  const tags = manifest.match(/<Payload [^>]+>/g) || [];
  const tag = tags.find((tag) =>
    /FilePath="packages\\vcRuntimeMinimum_amd64\\cab1\.cab"/.test(tag)
  );
  const name = tag?.match(/SourcePath="(a\d+)"/)?.[1];
  if (!name) throw new Error('x64 runtime payload was not found.');
  const dllFolder = path.join(work, 'x64-dlls');
  extract(path.join(payload.directory, name), dllFolder);
  for (const file of fs.readdirSync(dllFolder).filter((f) => f.endsWith('.dll_amd64'))) {
    const bytes = fs.readFileSync(path.join(dllFolder, file));
    const pe = bytes.readUInt32LE(0x3c);
    if (bytes.readUInt16LE(pe + 4) !== 0x8664) throw new Error('Runtime DLL is not x64: ' + file);
    fs.writeFileSync(path.join(output, file.replace('_amd64', '')), bytes);
  }
  if (!fs.existsSync(path.join(output, 'vcruntime140_1.dll')))
    throw new Error('Runtime extraction was incomplete.');
  fs.writeFileSync(
    path.join(output, 'runtime.json'),
    JSON.stringify({ version: '14.52.37025', source, sha256: expected }, null, 2)
  );
  console.log('Verified and extracted Microsoft x64 runtime; nothing installed.');
  function extract(file, directory) {
    const result = spawnSync(
      path.join(root, 'node_modules/7zip-bin/win/x64/7za.exe'),
      ['x', '-y', `-o${directory}`, file],
      { windowsHide: true, encoding: 'utf8' }
    );
    if (result.status !== 0) throw new Error('Runtime archive extraction failed: ' + result.stderr);
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
