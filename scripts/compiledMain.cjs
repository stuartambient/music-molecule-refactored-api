const fs = require('node:fs'),
  path = require('node:path');
function readCompiledMain(directory) {
  return fs
    .readdirSync(directory)
    .filter((file) => file.endsWith('.js'))
    .map((file) => fs.readFileSync(path.join(directory, file), 'utf8'))
    .join('\n');
}
function readArchivedMain(archive, prefix) {
  const asar = require('@electron/asar');
  const base = prefix.replaceAll(String.fromCharCode(92), '/').replace(/\/$/, '') + '/';
  return asar
    .listPackage(archive)
    .map((file) => file.replaceAll(String.fromCharCode(92), '/').replace(/^\//, ''))
    .filter(
      (file) =>
        file.startsWith(base) && file.endsWith('.js') && !file.slice(base.length).includes('/')
    )
    .map((file) => asar.extractFile(archive, path.normalize(file)).toString())
    .join('\n');
}
module.exports = { readCompiledMain, readArchivedMain };
