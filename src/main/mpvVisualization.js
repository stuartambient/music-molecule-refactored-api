// Audio statistics only: astats passes the audio samples through unchanged.
export function createMpvVisualization(service, onLevel) {
  let enabled = false,
    timer,
    owner,
    generation = 0;
  const label = 'mmvisualizer';
  async function tick(revision) {
    try {
      await service.enqueue(async () => {
        if (!enabled || revision !== generation || !service.client.socket) return;
        if (owner !== service.client.child) {
          await service.client.command([
            'af',
            'add',
            `@${label}:astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=RMS_level+Peak_level`
          ]);
          owner = service.client.child;
        }
        const metadata = await service.client.command(['get_property', `af-metadata/${label}`]);
        const amplitude = (key) => {
          const db = Number(metadata?.[`lavfi.astats.Overall.${key}`]);
          return Number.isFinite(db) ? Math.max(0, Math.min(1, 10 ** (db / 20))) : 0;
        };
        if (enabled && revision === generation)
          onLevel({
            level: amplitude('RMS_level'),
            peak: amplitude('Peak_level'),
            available: true
          });
      });
    } catch {
      if (enabled && revision === generation) onLevel({ level: 0, peak: 0, available: false });
    } finally {
      if (enabled && revision === generation) timer = setTimeout(() => tick(revision), 100);
    }
  }
  return {
    setEnabled(value) {
      if (enabled === value) return;
      enabled = value;
      const revision = ++generation;
      clearTimeout(timer);
      if (enabled) void tick(revision);
      else
        void service
          .enqueue(async () => {
            if (owner && owner === service.client.child && service.client.socket)
              await service.client.command(['af', 'remove', `@${label}`]);
            owner = null;
          })
          .catch(() => {
            owner = null;
          });
    }
  };
}
