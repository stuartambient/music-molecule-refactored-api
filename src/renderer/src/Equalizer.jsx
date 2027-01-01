import { useCallback, useEffect, useRef, useState } from 'react';
import { equalizerCurve, equalizerLabels, flatEqualizer } from '../../shared/equalizer.js';
import { normalizeMainTheme } from '../../shared/themePreferences.js';
import './appstyles/mainThemes.css';
import './style/Equalizer.css';
const gainLabel = (gain) => `${gain > 0 ? '+' : ''}${gain.toFixed(1)} dB`;
export default function Equalizer({ embedded = false, attached = false, onClose }) {
  const [presetEditor, setPresetEditor] = useState(false);
  const Surface = embedded ? 'section' : 'main';
  const pageClass =
    'equalizer-page' +
    (embedded ? ' equalizer-page--embedded' : '') +
    (presetEditor ? ' is-editing-presets' : '');
  const [snapshot, setSnapshot] = useState(null),
    [curve, setCurve] = useState(flatEqualizer);
  const [name, setName] = useState(''),
    [chosen, setChosen] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const current = useRef(curve),
    dirty = useRef(false),
    revision = useRef(0),
    timer = useRef(null),
    queue = useRef(Promise.resolve()),
    mounted = useRef(true);
  const accept = useCallback(
    (value) => {
      if (!mounted.current) return;
      setSnapshot(value);
      if (!dirty.current) {
        const next = equalizerCurve(value.settings);
        current.current = next;
        setCurve(next);
      }
      if (!embedded || attached)
        document.documentElement.className = normalizeMainTheme(value.theme);
    },
    [embedded, attached]
  );
  const send = (command, version = revision.current) => {
    clearTimeout(timer.current);
    const pendingCurve = { ...current.current, bands: [...current.current.bands] };
    const needsCurve = dirty.current && command.type !== 'set';
    setBusy(true);
    setError('');
    const work = queue.current.then(async () => {
      if (needsCurve) await window.ipcApi.updateEqualizer({ type: 'set', settings: pendingCurve });
      return window.ipcApi.updateEqualizer(command);
    });
    queue.current = work.catch(() => {});
    void work
      .then((value) => {
        if (!mounted.current) return;
        if (version === revision.current) dirty.current = false;
        accept(value);
      })
      .catch((failure) => {
        if (mounted.current)
          setError(failure.message || 'Equalizer settings could not be applied.');
      })
      .finally(() => {
        if (mounted.current && work === last.current) setBusy(false);
      });
    last.current = work;
    return work;
  };
  const last = useRef(null);
  const update = (next) => {
    revision.current++;
    dirty.current = true;
    current.current = next;
    setCurve(next);
    clearTimeout(timer.current);
    const version = revision.current;
    timer.current = setTimeout(() => {
      void send({ type: 'set', settings: next }, version).catch(() => {});
    }, 120);
  };
  useEffect(() => {
    mounted.current = true;
    if (!embedded) document.documentElement.dataset.equalizerSurface = 'true';
    if (attached) document.documentElement.dataset.attachedEqualizerSurface = 'true';
    let alive = true;
    const off = window.ipcApi.on('equalizer-state', (value) => {
      if (alive) accept(value);
    });
    window.ipcApi
      .getEqualizer()
      .then((value) => {
        if (alive) accept(value);
      })
      .catch((failure) => {
        if (alive) setError(failure.message);
      });
    return () => {
      alive = false;
      mounted.current = false;
      clearTimeout(timer.current);
      if (dirty.current) {
        const settings = { ...current.current, bands: [...current.current.bands] };
        void queue.current
          .then(() => window.ipcApi.updateEqualizer({ type: 'set', settings }))
          .catch(() => {});
      }
      off();
      if (!embedded) delete document.documentElement.dataset.equalizerSurface;
      if (attached) delete document.documentElement.dataset.attachedEqualizerSurface;
    };
  }, [accept, embedded, attached]);
  if (!snapshot)
    return (
      <Surface className={pageClass}>
        <p role="status">{error || 'Loading equalizer…'}</p>
      </Surface>
    );
  const presets = snapshot.settings.presets;
  const matches = (preset) =>
    preset.preamp === curve.preamp && preset.bands.every((gain, i) => gain === curve.bands[i]);
  const selected =
    presets.find((preset) => preset.name === chosen && matches(preset)) ||
    presets.find(
      (preset) =>
        preset.preamp === curve.preamp && preset.bands.every((gain, i) => gain === curve.bands[i])
    );
  const replacing = presets.some(
    (preset) => preset.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase()
  );
  const maxBoost = Math.max(0, ...curve.bands);
  const run = (command) => {
    void send(command).catch(() => {});
  };
  return (
    <Surface className={pageClass}>
      <header className="equalizer-heading">
        <div>
          <h1>Equalizer</h1>
          <span>mpv · 10 bands</span>
        </div>
        <label className="equalizer-enable">
          <input
            type="checkbox"
            checked={curve.enabled}
            onChange={(event) => update({ ...curve, enabled: event.target.checked })}
          />
          Enable equalizer
        </label>
        {onClose && (
          <button
            type="button"
            className="equalizer-close"
            aria-label="Close equalizer"
            title="Close equalizer"
            onClick={onClose}
          >
            ×
          </button>
        )}
      </header>
      <p
        className={'equalizer-status' + (snapshot.engine === 'mpv' ? ' is-mpv' : '')}
        role="status"
      >
        {snapshot.engine !== 'mpv'
          ? 'Choose mpv in Settings to hear this equalizer.'
          : curve.enabled
            ? 'Applied to main-player playback'
            : 'Equalizer off · original sound'}
      </p>
      <section className="equalizer-sliders" aria-label="Equalizer bands">
        {[
          {
            label: 'Pre',
            title: 'Preamp',
            value: curve.preamp,
            min: -24,
            change: (value) => ({ ...curve, preamp: value })
          },
          ...equalizerLabels.map((label, index) => ({
            label,
            title: `${label} Hz band`,
            value: curve.bands[index],
            min: -12,
            change: (value) => ({
              ...curve,
              bands: curve.bands.map((gain, i) => (i === index ? value : gain))
            })
          }))
        ].map((band, index) => (
          <label
            className={'equalizer-band' + (index === 0 ? ' equalizer-preamp' : '')}
            key={band.label}
          >
            <output title={gainLabel(band.value)}>
              {band.value > 0 ? '+' : ''}
              {band.value.toFixed(1)}
            </output>
            <input
              type="range"
              min={band.min}
              max={12}
              step={0.5}
              value={band.value}
              aria-label={band.title}
              aria-valuetext={gainLabel(band.value)}
              onChange={(event) => update(band.change(Number(event.target.value)))}
            />
            <span title={index === 0 ? 'Preamp · dB' : band.title}>{band.label}</span>
          </label>
        ))}
      </section>
      <div className="equalizer-presets">
        <label>
          Preset
          <select
            aria-label="Equalizer preset"
            value={selected?.name || ''}
            disabled={busy}
            onChange={(event) => {
              if (event.target.value) {
                setName(event.target.value);
                setChosen(event.target.value);
                run({ type: 'load', name: event.target.value });
              }
            }}
          >
            <option value="">
              {curve.bands.every((gain) => gain === 0) && curve.preamp === 0 ? 'Flat' : 'Custom'}
            </option>
            {presets.map((preset) => (
              <option key={preset.name}>{preset.name}</option>
            ))}
          </select>
        </label>
        <button type="button" disabled={busy} onClick={() => run({ type: 'reset' })}>
          {embedded ? 'Flat' : 'Reset to flat'}
        </button>
        {embedded && (
          <button
            type="button"
            aria-expanded={presetEditor}
            onClick={() => setPresetEditor((value) => !value)}
          >
            {presetEditor ? 'Back' : 'Save…'}
          </button>
        )}
        <div className="equalizer-save">
          <input
            aria-label="Preset name"
            placeholder="Name your preset"
            maxLength={64}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <button
            type="button"
            disabled={!name.trim() || busy}
            onClick={() => {
              setChosen(name.trim());
              run({ type: 'save', name });
            }}
          >
            {replacing ? 'Replace' : 'Save'}
          </button>
          <button
            type="button"
            disabled={!selected || busy}
            onClick={() => run({ type: 'delete', name: selected.name })}
          >
            Delete
          </button>
        </div>
      </div>
      <footer className="equalizer-footer">
        <span>{busy ? 'Saving…' : dirty.current ? 'Changes not saved' : 'Settings saved'}</span>
        <span>
          {maxBoost > 0
            ? `Boosting bands? Try preamp at −${maxBoost.toFixed(1)} dB.`
            : 'Preamp and band levels are in dB.'}
        </span>
      </footer>
      {(error || snapshot.error || !snapshot.available) && (
        <p className="equalizer-error" role="alert">
          {error || snapshot.error || 'mpv is unavailable in this installation.'}
        </p>
      )}
    </Surface>
  );
}
