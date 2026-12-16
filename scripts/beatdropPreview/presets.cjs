const fs = require('node:fs/promises'),
  path = require('node:path'),
  { createHash, randomInt } = require('node:crypto');
async function scanPresets(root) {
  const presets = [];
  async function visit(folder) {
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) continue;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) await visit(file);
      else if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.milk') {
        const relative = path.relative(root, file);
        presets.push({
          id: createHash('sha256').update(relative).digest('hex').slice(0, 24),
          name: entry.name.slice(0, -5),
          group: path.dirname(relative) === '.' ? 'Main collection' : path.dirname(relative),
          file
        });
      }
    }
  }
  await visit(root);
  presets.sort((a, b) => a.name.localeCompare(b.name) || a.group.localeCompare(b.group));
  return presets;
}
async function createPresetController({
  catalog,
  directory,
  command,
  onChange = () => {},
  now = () => performance.now(),
  timers = { setInterval, clearInterval },
  choose = (max) => randomInt(max)
}) {
  if (!catalog.length) throw new Error('No MilkDrop presets were found.');
  const byId = new Map(catalog.map((p) => [p.id, p]));
  let current = catalog.find((p) => p.name === 'Geiss - Aurora') || catalog[0],
    auto = false,
    seconds = 30,
    playing = false,
    active = true,
    ready = false,
    elapsed = 0,
    last = now(),
    closed = false,
    busy = false,
    error = '',
    queue = Promise.resolve();
  const slots = [path.join(directory, 'A.milk'), path.join(directory, 'B.milk')];
  await fs.mkdir(directory, { recursive: true });
  await Promise.all(slots.map((file) => fs.copyFile(current.file, file)));
  const state = () => ({
    selectedId: current.id,
    name: current.name,
    group: current.group,
    auto,
    seconds,
    playing,
    ready,
    busy,
    error
  });
  const publish = () => onChange(state());
  async function select(id) {
    if (closed) return;
    if (!byId.has(id)) throw new Error('That preset is not in this collection.');
    const run = async () => {
      if (closed) return;
      if (!ready) throw new Error('The visualizer is still starting.');
      busy = true;
      error = '';
      publish();
      try {
        const selected = byId.get(id);
        // Native startup/reloads can choose either A/B slot as their current index.
        // Replace both complete files before advancing, so the requested preset
        // is selected regardless of that native cursor.
        for (const file of slots) {
          const pending = file + '.pending';
          await fs.copyFile(selected.file, pending);
          await fs.rename(pending, file);
        }
        if (closed) return;
        command('P');
        current = selected;
        elapsed = 0;
        last = now();
      } catch (failure) {
        error = `Could not load preset: ${failure.message}`;
        throw failure;
      } finally {
        busy = false;
        publish();
      }
    };
    const result = queue.then(run);
    queue = result.catch(() => {});
    return result;
  }
  function next() {
    let index = choose(catalog.length);
    if (catalog.length > 1 && catalog[index].id === current.id)
      index = (index + 1) % catalog.length;
    return select(catalog[index].id);
  }
  const interval = timers.setInterval(() => {
    const currentTime = now(),
      delta = Math.max(0, currentTime - last);
    last = currentTime;
    if (!closed && active && ready && auto && playing && !busy) {
      elapsed += delta;
      if (elapsed >= seconds * 1000) {
        elapsed = 0;
        void next().catch(() => {});
      }
    }
  }, 250);
  interval?.unref?.();
  return {
    state,
    slots,
    directory,
    catalog: () => catalog.map(({ id, name, group }) => ({ id, name, group })),
    ready() {
      if (ready || closed) return;
      command('O');
      command('P');
      ready = true;
      last = now();
      publish();
    },
    select,
    next,
    settings(value) {
      if (
        typeof value.auto !== 'boolean' ||
        !Number.isInteger(value.seconds) ||
        value.seconds < 5 ||
        value.seconds > 600
      )
        throw new Error('Choose an interval from 5 to 600 seconds.');
      auto = value.auto;
      seconds = value.seconds;
      elapsed = 0;
      last = now();
      publish();
    },
    setActive(value) {
      active = !!value;
      last = now();
    },
    async reset() {
      ready = false;
      await queue;
      current = catalog.find((p) => p.name === 'Geiss - Aurora') || catalog[0];
      elapsed = 0;
      error = '';
      last = now();
      await Promise.all(slots.map((file) => fs.copyFile(current.file, file)));
      publish();
    },
    setPlaying(value) {
      last = now();
      playing = !!value;
      publish();
    },
    async close() {
      closed = true;
      timers.clearInterval(interval);
      await queue;
    }
  };
}
module.exports = { scanPresets, createPresetController };
