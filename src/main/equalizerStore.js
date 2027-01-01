import { equalizerPreferences, validEqualizerCommand, flatEqualizer } from '../shared/equalizer.js';
export function createEqualizerStore({
  getPreferences,
  savePreferences,
  apply,
  onChange = () => {}
}) {
  let settings,
    initial,
    pending = Promise.resolve();
  const ready = () =>
    (initial ||= Promise.resolve()
      .then(async () => {
        settings = equalizerPreferences((await getPreferences()).equalizer);
        await apply(settings);
      })
      .catch((error) => {
        initial = null;
        throw error;
      }));
  return {
    ready,
    async read() {
      await ready();
      return structuredClone(settings);
    },
    update(command) {
      if (!validEqualizerCommand(command))
        return Promise.reject(new Error('Invalid equalizer settings.'));
      const job = pending.then(async () => {
        await ready();
        const next = structuredClone(settings);
        if (command.type === 'set') Object.assign(next, command.settings);
        else if (command.type === 'reset')
          Object.assign(next, flatEqualizer(), { enabled: settings.enabled });
        else {
          const name = command.name.trim();
          const index = next.presets.findIndex(
            (preset) => preset.name.toLocaleLowerCase() === name.toLocaleLowerCase()
          );
          if (command.type === 'save') {
            const preset = { name, preamp: next.preamp, bands: [...next.bands] };
            if (index >= 0) next.presets[index] = preset;
            else {
              if (next.presets.length >= 40)
                throw new Error('You can save up to 40 presets. Delete one before adding another.');
              next.presets.push(preset);
            }
          } else {
            if (index < 0) throw new Error('That preset is no longer available.');
            if (command.type === 'load') Object.assign(next, next.presets[index]);
            else next.presets.splice(index, 1);
          }
        }
        // Curves and preset names are the only values written; preserve other preferences.
        const normalized = equalizerPreferences(next);
        await apply(normalized);
        try {
          if (!(await savePreferences({ equalizer: normalized })))
            throw new Error('Equalizer settings could not be saved.');
        } catch (error) {
          await apply(settings);
          throw error;
        }
        settings = normalized;
        onChange(structuredClone(settings));
        return structuredClone(settings);
      });
      pending = job.catch(() => {});
      return job;
    }
  };
}
