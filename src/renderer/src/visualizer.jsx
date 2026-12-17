import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style/Visualizer.css';
import SearchLoading from './components/SearchLoading';
const idle = { title: '', artist: '', playing: false, level: 0, peak: 0, available: true };

export default function Visualizer() {
  const style = 'milkdrop';
  const [frame, setFrame] = useState(idle);
  const [intensity, setIntensity] = useState(1.2);
  const [renderError, setRenderError] = useState('');
  const [readyStyle, setReadyStyle] = useState(null);
  const [presetNames, setPresetNames] = useState([]);
  const [presetIndex, setPresetIndex] = useState(0);
  const [autoPresets, setAutoPresets] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const milkdropControls = useRef(null),
    presetPanel = useRef(null),
    canvas = useRef(null);
  const live = useRef({ frame, intensity, autoPresets });
  live.current = { frame, intensity, autoPresets };
  useEffect(() => {
    let mounted = true;
    const off = window.visualizerApi.on('visualizer-state', (value) => {
      if (mounted) setFrame(value);
    });
    window.visualizerApi
      .getVisualizerState()
      .then((value) => {
        if (mounted) setFrame(value);
      })
      .catch(() => {});
    const escape = (event) => {
      if (event.key === 'Escape') window.visualizerApi.visualizerAction('exit-fullscreen');
    };
    const dismissPresets = (event) => {
      const panel = presetPanel.current;
      if (panel?.open && !panel.contains(event.target)) panel.open = false;
    };
    document.addEventListener('pointerdown', dismissPresets);
    window.addEventListener('keydown', escape);
    return () => {
      mounted = false;
      off();
      window.removeEventListener('keydown', escape);
      document.removeEventListener('pointerdown', dismissPresets);
    };
  }, []);
  useEffect(() => {
    window.visualizerApi.visualizerStyle?.('milkdrop');
    let cancelled = false,
      milkdrop,
      raf,
      previous = 0,
      announced = false;
    const announce = () => {
      if (!announced && !cancelled) {
        announced = true;
        requestAnimationFrame(() => {
          if (!cancelled) window.visualizerApi.visualizerReady?.();
        });
      }
    };
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const unavailable = () => {
      if (cancelled) return;
      cancelAnimationFrame(raf);
      announce();
      setRenderError(
        'Butterchurn graphics are unavailable. Try reopening the visualizer or check hardware acceleration in Settings.'
      );
    };
    function paint(now) {
      if (cancelled) return;
      raf = requestAnimationFrame(paint);
      if (document.hidden || now - previous < (reducedMotion.matches ? 100 : 32)) return;
      const dt = Math.min(0.1, (now - (previous || now)) / 1000);
      previous = now;
      try {
        milkdrop.resize(
          canvas.current.clientWidth,
          canvas.current.clientHeight,
          Math.min(window.devicePixelRatio || 1, 1.5)
        );
        const value = live.current;
        const drew = milkdrop.render(
          value.frame,
          value.intensity,
          dt,
          value.autoPresets && !reducedMotion.matches
        );
        if (drew || value.frame.analysisError) announce();
      } catch {
        unavailable();
      }
    }
    (async () => {
      try {
        const [{ createMilkdrop, milkdropPresetNames }, savedPreset] = await Promise.all([
          import('./utility/visualizerMilkdrop'),
          window.visualizerApi.getButterchurnPreset().catch(() => undefined)
        ]);
        if (cancelled) return;
        let initialized = false;
        milkdrop = createMilkdrop(
          canvas.current,
          unavailable,
          (index) => {
            setPresetIndex(index);
            if (initialized) {
              window.visualizerApi
                .setButterchurnPreset(milkdropPresetNames[index])
                .then((saved) => {
                  if (!saved) console.error('Could not save Butterchurn preset.');
                })
                .catch((error) => console.error('Could not save Butterchurn preset.', error));
            }
          },
          savedPreset
        );
        initialized = true;
        milkdropControls.current = milkdrop;
        setPresetNames(milkdropPresetNames);
        setReadyStyle('milkdrop');
        raf = requestAnimationFrame(paint);
      } catch {
        unavailable();
      }
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      milkdrop?.dispose();
      milkdropControls.current = null;
    };
  }, [attempt]);
  return (
    <main className="visualizer visualizer-milkdrop">
      <canvas key={attempt} ref={canvas} aria-hidden="true" data-visual-style={style} />
      <SearchLoading
        loading={!renderError && readyStyle !== style}
        requestKey={style}
        label="Loading Butterchurn…"
      />
      <header>
        <span className="visualizer-brand">
          <i />
          <i />
          <i />
          music molecule <b>/ visualizer</b>
        </span>
        <button
          onClick={() => window.visualizerApi.visualizerAction('fullscreen')}
          title="Toggle fullscreen · Esc to exit"
        >
          Fullscreen <span aria-hidden="true">↗</span>
        </button>
      </header>
      {style === 'milkdrop' && frame.source === 'mpv' && frame.playing && frame.analysisError && (
        <div className="visualizer-engine-note" role="status">
          <strong>Audio analysis unavailable</strong>
          <p>{frame.analysisError}</p>
        </div>
      )}
      <section className="visualizer-now-playing">
        <p className="visualizer-status">
          <span className={frame.playing ? 'signal playing' : 'signal'} />
          {frame.playing ? 'Playing' : frame.title ? 'Paused' : 'Ready to listen'}
        </p>
        <h1 title={frame.title}>{frame.title || 'Let the music take shape'}</h1>
        <p className="visualizer-artist" title={frame.artist}>
          {frame.artist || 'Play a track in Music Molecule'}
        </p>
        {frame.playing && !frame.available && !frame.analysisPending && !frame.analysisError && (
          <p className="visualizer-unavailable">Audio analysis is not available for this output.</p>
        )}
      </section>
      {renderError && (
        <div className="visualizer-render-error" role="status">
          <p>{renderError}</p>
          <button
            onClick={() => {
              setRenderError('');
              setReadyStyle(null);
              setAttempt((value) => value + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      <footer>
        <span className="visualizer-style">Butterchurn</span>
        <label>
          Intensity
          <input
            aria-label="Visual intensity"
            type="range"
            min="0.3"
            max="3"
            step="0.1"
            value={intensity}
            onChange={(event) => setIntensity(Number(event.target.value))}
          />
        </label>
        {style === 'milkdrop' && (
          <details
            ref={presetPanel}
            className="visualizer-presets"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation();
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary').focus();
              }
            }}
          >
            <summary title="Choose a preset or change automatic transitions">Presets</summary>
            <div className="visualizer-preset-controls">
              <label>
                Preset
                <select
                  aria-label="Butterchurn preset"
                  value={presetIndex}
                  onChange={(event) =>
                    milkdropControls.current?.preset(
                      Number(event.target.value),
                      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 3
                    )
                  }
                >
                  {presetNames.map((name, index) => (
                    <option value={index} key={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() =>
                  milkdropControls.current?.preset(
                    (presetIndex + 1) % presetNames.length,
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 3
                  )
                }
                disabled={!presetNames.length}
                title="Blend into the next preset"
              >
                Next
              </button>
              <label title="Change presets every 45 seconds of playback">
                <input
                  type="checkbox"
                  aria-label="Auto change presets"
                  checked={autoPresets}
                  onChange={(event) => setAutoPresets(event.target.checked)}
                />
                Auto
              </label>
            </div>
          </details>
        )}
        <span className="visualizer-meter" aria-hidden="true">
          <i
            style={{ width: `${Math.min(100, Math.sqrt(frame.playing ? frame.level : 0) * 140)}%` }}
          />
        </span>
      </footer>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Visualizer />);
