import { useContext, useEffect, useState } from 'react';
import { FaSlidersH } from 'react-icons/fa';
import InfoDialog from './InfoDialog';
import { EqualizerPanelContext } from '../equalizerPanelContext';
import '../style/EqualizerButton.css';
export default function EqualizerButton() {
  const panel = useContext(EqualizerPanelContext);
  const [error, setError] = useState('');
  const [active, setActive] = useState(false);
  useEffect(() => {
    const api = window.ipcApi;
    if (!api?.getEqualizer) return;
    let alive = true;
    let received = false;
    const accept = (value) => {
      if (alive)
        setActive(
          value.settings.enabled && value.engine === 'mpv' && value.available && !value.error
        );
    };
    const off = api.on('equalizer-state', (value) => {
      received = true;
      accept(value);
    });
    api
      .getEqualizer()
      .then((value) => {
        if (!received) accept(value);
      })
      .catch(() => {});
    return () => {
      alive = false;
      off();
    };
  }, []);
  if (!window.ipcApi?.openEqualizer) return null;
  const status = active ? 'On' : 'Off';
  return (
    <>
      <button
        type="button"
        className={'equalizer-button btn' + (active ? ' is-enabled' : '')}
        title={`Equalizer — ${status}`}
        aria-label={`${panel?.open ? 'Close' : 'Open'} equalizer — ${status}`}
        aria-expanded={panel ? panel.open : undefined}
        onClick={() => {
          if (panel) panel.toggle();
          else window.ipcApi.openEqualizer().catch((failure) => setError(failure.message));
        }}
      >
        <FaSlidersH aria-hidden="true" />
      </button>
      {error && (
        <InfoDialog title="Equalizer could not open" onClose={() => setError('')}>
          <p>{error}</p>
        </InfoDialog>
      )}
    </>
  );
}
