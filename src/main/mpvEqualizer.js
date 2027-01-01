import { equalizerCurve, equalizerFrequencies, flatEqualizer } from '../shared/equalizer.js';
export const equalizerFilterLabel = 'mmequalizer';
const volume = (db) => String(10 ** (db / 20));
export function equalizerFilter(settings) {
  const curve = equalizerCurve(settings);
  const filters = [
    `volume@mmpreamp=volume=${volume(curve.preamp)}:precision=double`,
    ...equalizerFrequencies.map(
      (frequency, i) => `equalizer@mmband${i}=f=${frequency}:t=o:w=1:g=${curve.bands[i]}:r=f64`
    )
  ];
  return `@${equalizerFilterLabel}:lavfi=[${filters.join(',')}]`;
}
// Only this labelled filter is owned here; visualizer/statistics filters stay intact.
export function createMpvEqualizer(client) {
  let settings = flatEqualizer(),
    applied = null,
    owner = null;
  const reset = () => {
    applied = null;
    owner = null;
  };
  const apply = async () => {
    if (owner !== client.child) reset();
    if (!settings.enabled) {
      if (applied) await client.command(['af', 'remove', '@' + equalizerFilterLabel]);
      applied = null;
      owner = client.child;
      return;
    }
    if (!applied) {
      await client.command(['af', 'add', equalizerFilter(settings)]);
    } else {
      if (applied.preamp !== settings.preamp)
        await client.command([
          'af-command',
          equalizerFilterLabel,
          'volume',
          volume(settings.preamp),
          'volume@mmpreamp'
        ]);
      for (let i = 0; i < settings.bands.length; i++) {
        if (applied.bands[i] !== settings.bands[i])
          await client.command([
            'af-command',
            equalizerFilterLabel,
            'gain',
            String(settings.bands[i]),
            `equalizer@mmband${i}`
          ]);
      }
    }
    applied = structuredClone(settings);
    owner = client.child;
  };
  return {
    apply,
    reset,
    async set(value) {
      const previous = settings;
      settings = equalizerCurve(value);
      if (!client.socket) return;
      try {
        await apply();
      } catch (error) {
        settings = previous;
        // A failed update must not leave half of a curve active.
        try {
          await client.command(['af', 'remove', '@' + equalizerFilterLabel]);
        } catch {
          /* No filter may have been installed. */
        }
        reset();
        try {
          await apply();
        } catch {
          /* Preserve the original failure for the UI. */
        }
        throw error;
      }
    }
  };
}
