import { useState } from 'react';
import { MdGraphicEq } from 'react-icons/md';
import InfoDialog from './InfoDialog';

export default function ButterchurnButton() {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState('');
  async function open() {
    setOpening(true);
    setError('');
    try {
      await window.ipcApi.openButterchurn();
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
        title="Open Butterchurn visualizer"
        aria-label="Open Butterchurn visualizer"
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
