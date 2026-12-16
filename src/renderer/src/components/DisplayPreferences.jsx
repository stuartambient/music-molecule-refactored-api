import { useEffect, useState } from 'react';
import '../style/DisplayPreferences.css';

export default function DisplayPreferences() {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    Promise.resolve()
      .then(() => window.ipcApi.getDisplaySettings())
      .then((value) => {
        if (current) setSettings(value);
      })
      .catch(() => {
        if (current) setError('Could not load display settings. Please try again.');
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [reload]);

  async function change(key, enabled) {
    setSaving(true);
    setError('');
    try {
      if (!(await window.ipcApi.savePreferences({ [key]: enabled })))
        throw new Error('Save failed');
      setSettings((current) =>
        key === 'hardwareAcceleration'
          ? {
              ...current,
              enabled,
              restartRequired: enabled !== current.runningEnabled
            }
          : { ...current, mainWindowAlwaysOnTop: enabled }
      );
    } catch {
      setError('Could not save the display setting. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  async function restart() {
    setRestarting(true);
    setError('');
    try {
      const result = await window.ipcApi.restartApplication();
      if (!result?.ok) {
        setError(result?.message || 'Could not restart Music Molecule. Please try again.');
        setRestarting(false);
      }
    } catch {
      setError('Could not restart Music Molecule. Please try again.');
      setRestarting(false);
    }
  }
  return (
    <div className="display-preferences" aria-busy={loading || saving || restarting}>
      {loading ? (
        <p role="status">Loading display settings…</p>
      ) : settings ? (
        <>
          <label className="display-toggle" htmlFor="main-window-always-on-top">
            <input
              id="main-window-always-on-top"
              type="checkbox"
              checked={settings.mainWindowAlwaysOnTop === true}
              disabled={saving || restarting}
              aria-describedby="main-window-always-on-top-help"
              onChange={(event) => change('mainWindowAlwaysOnTop', event.target.checked)}
            />
            <span>Always on top</span>
          </label>
          <p id="main-window-always-on-top-help" className="settings-help">
            Keep the player, compact player and library views above other apps. Applies immediately.
          </p>
          <label className="display-toggle" htmlFor="hardware-acceleration">
            <input
              id="hardware-acceleration"
              type="checkbox"
              checked={settings.enabled}
              disabled={saving || restarting}
              onChange={(event) => change('hardwareAcceleration', event.target.checked)}
            />
            <span>Use hardware acceleration</span>
          </label>
          <p className="settings-help">
            Use your graphics hardware to draw the app. Enabled by default. Try turning this off if
            you experience graphics or driver problems. Changes require restarting Music Molecule.
          </p>
          {settings.restartRequired && (
            <div className="display-restart">
              <p role="status">Saved. Restart Music Molecule to apply this change.</p>
              <button type="button" disabled={saving || restarting} onClick={restart}>
                {restarting ? 'Restarting…' : 'Restart Music Molecule'}
              </button>
              <p className="settings-help">
                Restarting stops playback. Finish or close tag editors first.
              </p>
            </div>
          )}
        </>
      ) : (
        <button type="button" onClick={() => setReload((value) => value + 1)}>
          Try again
        </button>
      )}
      {error && (
        <p className="settings-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
