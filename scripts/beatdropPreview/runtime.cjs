const fs = require('node:fs');
const path = require('node:path');
function prepareRuntime(bundle, directory) {
  fs.mkdirSync(directory, { recursive: true });
  for (const file of fs
    .readdirSync(bundle)
    .filter(
      (name) =>
        ['BeatDrop_x64.exe', 'beatdrop.ini', 'beatdrop_img.ini', 'beatdrop_msg.ini'].includes(
          name
        ) || name.endsWith('.dll')
    )) {
    const source = path.join(bundle, file);
    if (fs.existsSync(source)) fs.copyFileSync(source, path.join(directory, file));
  }
  // Native configuration and shader caches live beside the engine. Installed resources are immutable.
  const resources = path.join(directory, 'BeatDrop Resources');
  fs.mkdirSync(resources);
  for (const name of ['data', 'dlls', 'presets', 'textures', 'startuppreset', 'docs']) {
    const source = path.join(bundle, 'BeatDrop Resources', name);
    if (fs.existsSync(source)) fs.symlinkSync(source, path.join(resources, name), 'junction');
  }
  fs.mkdirSync(path.join(resources, 'shadercache'));
  return directory;
}
module.exports = { prepareRuntime };
