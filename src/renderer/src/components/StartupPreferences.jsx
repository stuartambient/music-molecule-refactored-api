import { useEffect, useState } from 'react';
import { normalizeStartupPage, startupPages } from '../../../shared/startupPage';
export default function StartupPreferences() {
  const [value, setValue] = useState('automatic');
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoaded(false);
    setError('');
    Promise.resolve()
      .then(() => window.ipcApi.getPreferences())
      .then((preferences) => {
        if (active) {
          setValue(normalizeStartupPage(preferences?.startupPage));
          setLoaded(true);
        }
      })
      .catch(() => {
        if (active) setError('Could not load the startup page. Retry before changing it.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);
  async function change(next) {
    const previous = value;
    setValue(next);
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      if (!(await window.ipcApi.savePreferences({ startupPage: next })))
        throw new Error('Save failed');
      setSaved(true);
    } catch {
      setValue(previous);
      setError('Could not save the startup page. Please try again.');
    } finally {
      setSaving(false);
    }
  }
  return (
    <div aria-busy={loading || saving}>
      <label className="startup-page-label" htmlFor="startup-page">
        Open on startup
      </label>
      <select
        id="startup-page"
        value={value}
        disabled={loading || saving || !loaded}
        onChange={(event) => change(event.target.value)}
        aria-describedby="startup-page-help"
      >
        {startupPages.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
      <p className="settings-help" id="startup-page-help">
        Applies the next time you open Music Molecule. Opening music from Explorer takes priority.
        Playback does not start just because you choose a startup page.
      </p>
      {loading && <p role="status">Loading startup preference…</p>}
      {saved && (
        <p className="settings-result" role="status">
          Startup page saved.
        </p>
      )}
      {error && (
        <div className="settings-error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            disabled={saving}
            onClick={() => setReload((current) => current + 1)}
          >
            Retry loading preference
          </button>
        </div>
      )}
    </div>
  );
}
