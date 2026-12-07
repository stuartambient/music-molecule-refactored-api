import './styles/CustomLoadingOverlay.css';

const CustomLoadingOverlay = ({ root, phase, error }) => {
  const message = phase === 'error' ? 'Could not load tracks.' : 'Loading tracks…';
  return (
    <div className="table-loading-status" role={phase === 'error' ? 'alert' : 'status'} aria-live="polite">
      {phase !== 'error' && <div className="table-overlay" aria-hidden="true" />}
      {root && <div className="table-loading-root" title={root}>{root}</div>}
      <p className="table-loading-detail">{message}</p>
      {error && <p className="table-loading-error">{error}</p>}
    </div>
  );
};

export default CustomLoadingOverlay;
