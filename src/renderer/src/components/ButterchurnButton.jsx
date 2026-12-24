import { useState } from 'react';
import { MdGraphicEq } from 'react-icons/md';
import InfoDialog from './InfoDialog';
import useIpcEvent from '../hooks/useIpcEvent';

export default function ButterchurnButton() {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  const [visible, setVisible] = useState(false);
  useIpcEvent('visualizer-visibility', setVisible);
  async function open() {
    setOpening(true);
    setError('');
    try {
      setVisible(await window.ipcApi.toggleButterchurn());
    } catch (error) {
      setError(error.message || 'Please try opening the visualizer again.');
    } finally {
      setOpening(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="btn butterchurn-button"
        title={visible ? 'Close Butterchurn visualizer' : 'Open Butterchurn visualizer'}
        aria-label={visible ? 'Close Butterchurn visualizer' : 'Open Butterchurn visualizer'}
        aria-pressed={visible}
        disabled={opening}
        aria-busy={opening}
        onClick={open}
      >
        <MdGraphicEq aria-hidden="true" />
      </button>
      {error && (
        <InfoDialog
          title="Butterchurn could not open"
          closeLabel="Close visualizer error"
          onClose={() => setError('')}
        >
          <p>{error}</p>
        </InfoDialog>
      )}
    </>
  );
}
