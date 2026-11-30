import { useEffect, useState } from 'react';
import './ScanProgress.css';

function scanDuration(seconds) {
  const value = Math.max(0, Math.floor(seconds));
  if (value >= 3600) return `${Math.floor(value / 3600)}h ${Math.floor((value % 3600) / 60)}m`;
  if (value >= 60) return `${Math.floor(value / 60)}m ${value % 60}s`;
  return `${value}s`;
}
const phases = {
  starting: 'Starting scan',
  discovering: 'Discovering files',
  comparing: 'Comparing with catalog',
  metadata: 'Reading metadata',
  covers: 'Finding album covers',
  'album-times': 'Reading album details',
  checking: 'Checking for changed files',
  saving: 'Updating catalog'
};
export default function ScanProgress({ visible = true }) {
  const [jobs, setJobs] = useState([]),
    [now, setNow] = useState(Date.now);
  useEffect(() => {
    let current = true,
      received = false;
    const off = window.ipcApi.on?.('scan-progress', (snapshot) => {
      received = true;
      if (current) setJobs(snapshot);
    });
    Promise.resolve(window.ipcApi.getScanProgress?.() || [])
      .then((snapshot) => {
        if (current && !received) setJobs(snapshot);
      })
      .catch(() => {});
    return () => {
      current = false;
      off?.();
    };
  }, []);
  useEffect(() => {
    if (!jobs.length) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [jobs.length]);
  if (!visible || !jobs.length) return null;
  return (
    <aside className="scan-progress" aria-label="Library scan progress">
      {jobs.map((job) => {
        const known = Number.isFinite(job.total) && job.total > 0;
        const stale = now - job.updatedAt > 15000;
        const title =
          job.kind === 'folders'
            ? 'Album scan'
            : job.kind === 'metadata'
              ? 'Catalog Report'
              : 'Track scan';
        const phaseLabel =
          job.phase === 'discovering' && job.kind === 'folders'
            ? 'Discovering albums'
            : phases[job.phase] || 'Scanning';
        return (
          <section key={job.id} className="scan-progress-job">
            <div className="scan-progress-heading">
              <strong>{title}</strong>
              <span>Elapsed {scanDuration((now - job.startedAt) / 1000)}</span>
            </div>
            <div role="status">
              {phaseLabel}
              {known
                ? `: ${job.processed.toLocaleString()} of ${job.total.toLocaleString()}`
                : job.phase === 'discovering'
                  ? `: ${(job.processed || 0).toLocaleString()} found in this root`
                  : ''}
            </div>
            <div
              className={`scan-progress-line${known ? '' : ' scan-progress-line--unknown'}`}
              role="progressbar"
              aria-label={`${title}: ${phaseLabel}`}
              aria-valuemin={known ? 0 : undefined}
              aria-valuemax={known ? job.total : undefined}
              aria-valuenow={known ? job.processed : undefined}
            >
              <span
                style={
                  known
                    ? { width: `${Math.min(100, (100 * job.processed) / job.total)}%` }
                    : undefined
                }
              />
            </div>
            {job.root && (
              <div className="scan-progress-path" title={job.root}>
                {job.root}
              </div>
            )}
            <div
              className="scan-progress-estimate"
              title={job.currentFile ? `Last reported file: ${job.currentFile}` : undefined}
            >
              {stale
                ? 'Still working — waiting for the current file or drive…'
                : job.phase === 'saving'
                  ? 'Finishing catalog changes…'
                  : Number.isFinite(job.estimatedSeconds)
                    ? `About ${scanDuration(job.estimatedSeconds)} remaining in this stage`
                    : 'Calculating remaining time…'}
            </div>
          </section>
        );
      })}
    </aside>
  );
}
