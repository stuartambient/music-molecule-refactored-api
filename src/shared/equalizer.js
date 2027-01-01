export const equalizerFrequencies = Object.freeze([
  31.25, 62.5, 125, 250, 500, 1000, 2000, 4000, 8000, 16000
]);
export const equalizerLabels = Object.freeze([
  '31',
  '63',
  '125',
  '250',
  '500',
  '1k',
  '2k',
  '4k',
  '8k',
  '16k'
]);
const number = (value, low, high) =>
  Number.isFinite(value) ? Math.round(Math.max(low, Math.min(high, value)) * 10) / 10 : 0;
export const flatEqualizer = () => ({
  enabled: false,
  preamp: 0,
  bands: equalizerFrequencies.map(() => 0)
});
export function equalizerCurve(value) {
  return {
    enabled: value?.enabled === true,
    preamp: number(value?.preamp, -24, 12),
    bands: equalizerFrequencies.map((_, i) => number(value?.bands?.[i], -12, 12))
  };
}
export const presetName = (value) =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.trim().length <= 64 &&
  [...value].every((character) => character.charCodeAt(0) >= 32 && character.charCodeAt(0) !== 127);
export function equalizerPreferences(value) {
  const seen = new Set();
  const presets = (Array.isArray(value?.presets) ? value.presets : [])
    .filter((entry) => {
      if (!presetName(entry?.name)) return false;
      const key = entry.name.trim().toLocaleLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 40)
    .map((entry) => ({
      name: entry.name.trim(),
      preamp: equalizerCurve(entry).preamp,
      bands: equalizerCurve(entry).bands
    }));
  return { ...equalizerCurve(value), presets };
}
const plain = (value) => value && Object.getPrototypeOf(value) === Object.prototype;
export function validEqualizerCommand(value) {
  if (!plain(value)) return false;
  const keys = Object.keys(value);
  if (value.type === 'reset') return keys.length === 1;
  if (['save', 'load', 'delete'].includes(value.type))
    return keys.length === 2 && keys.includes('name') && presetName(value.name);
  if (
    value.type !== 'set' ||
    keys.length !== 2 ||
    !keys.includes('settings') ||
    !plain(value.settings)
  )
    return false;
  const curve = value.settings;
  return (
    Object.keys(curve).length === 3 &&
    typeof curve.enabled === 'boolean' &&
    Number.isFinite(curve.preamp) &&
    curve.preamp >= -24 &&
    curve.preamp <= 12 &&
    Array.isArray(curve.bands) &&
    curve.bands.length === 10 &&
    curve.bands.every((gain) => Number.isFinite(gain) && gain >= -12 && gain <= 12)
  );
}
