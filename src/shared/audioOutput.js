export const isAudioDeviceId = (value) =>
  typeof value === 'string' &&
  value.length > 0 &&
  value.length <= 4096 &&
  value.trim().length > 0 &&
  !value.includes('\0');
export const normalizeAudioDevice = (value) => (isAudioDeviceId(value) ? value : 'auto');
export function normalizeAudioDevices(devices) {
  const result = [{ name: 'auto', description: 'System default' }],
    seen = new Set(['auto']);
  for (const device of Array.isArray(devices) ? devices : []) {
    if (!isAudioDeviceId(device?.name) || seen.has(device.name)) continue;
    seen.add(device.name);
    result.push({
      name: device.name,
      description:
        typeof device.description === 'string' && device.description
          ? device.description.slice(0, 4096)
          : device.name
    });
  }
  return result;
}
