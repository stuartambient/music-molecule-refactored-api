import { useState } from 'react';
import RebuildTagsButton from '../RebuildTagsButton';
import { IoMdRefreshCircle } from 'react-icons/io';
import './styles/RescanButtonRenderer.css';

const RescanButtonRenderer = ({ data }) => {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!data?.track_id) return null;
  if (!data.error) return <RebuildTagsButton track={data} disabled={pending} restoreOnly />;

  async function handleRescanTrack() {
    setPending(true);
    setError('');
    try {
      await window.tagEditApi.rescanTrackError(data.audiotrack, data.track_id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rescan-cell">
      <button
        type="button"
        className="rescan-btn"
        onClick={handleRescanTrack}
        disabled={pending}
        aria-busy={pending}
        title={pending ? 'Rescanning file…' : 'Rescan file'}
        aria-label="Rescan"
      >
        <IoMdRefreshCircle />
      </button>
      <RebuildTagsButton track={data} disabled={pending} />
      <span className="rescan-msg">{error || data.error}</span>
    </div>
  );
};

export default RescanButtonRenderer;
