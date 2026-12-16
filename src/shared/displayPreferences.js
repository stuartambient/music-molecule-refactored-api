// Existing profiles inherit Electron's default unless explicitly disabled.
export const hardwareAccelerationEnabled = (preferences = {}) =>
  preferences.hardwareAcceleration !== false;

export const mainWindowAlwaysOnTopEnabled = (preferences = {}) =>
  preferences.mainWindowAlwaysOnTop === true;

export function displaySettings(preferences, runningEnabled) {
  const enabled = hardwareAccelerationEnabled(preferences);
  return {
    enabled,
    runningEnabled,
    restartRequired: enabled !== runningEnabled,
    mainWindowAlwaysOnTop: mainWindowAlwaysOnTopEnabled(preferences)
  };
}
