/* global document, window */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import ScanProgress from '../src/renderer/src/components/ScanProgress';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
let listener,
  finishInitial,
  off = false;
window.ipcApi = {
  on: (channel, callback) => {
    assert(channel === 'scan-progress', 'Wrong event');
    listener = callback;
    return () => {
      off = true;
    };
  },
  getScanProgress: () =>
    new Promise((resolve) => {
      finishInitial = resolve;
    })
};
window.scanProgressTests = (async () => {
  const host = document.body.appendChild(document.createElement('div'));
  host.className = 'container basic';
  host.style.cssText = 'height:650px;width:1000px';
  const root = createRoot(host);
  await act(async () => root.render(<ScanProgress />));
  const job = {
    id: 'first',
    kind: 'files',
    phase: 'metadata',
    processed: 1250,
    total: 8400,
    startedAt: Date.now() - 130000,
    updatedAt: Date.now(),
    estimatedSeconds: 720
  };
  await act(async () => listener([job]));
  await act(async () => finishInitial([]));
  assert(
    document.body.textContent.includes('1,250 of 8,400'),
    'Initial fetch overwrote newer progress'
  );
  assert(document.body.textContent.includes('12m'), 'Remaining time missing');
  assert(document.body.textContent.includes('2m 10s'), 'Elapsed time missing');
  const panel = document.querySelector('.scan-progress');
  const bounds = panel.getBoundingClientRect();
  assert(
    bounds.width > 100 && bounds.width <= 360 && bounds.right <= window.innerWidth,
    'Progress panel does not fit'
  );
  assert(
    document.querySelector('[role="progressbar"]').getAttribute('aria-valuenow') === '1250',
    'Determinate progress missing'
  );
  await act(async () =>
    listener([
      {
        ...job,
        phase: 'discovering',
        root: 'F:/Music',
        processed: 6230,
        total: null,
        estimatedSeconds: null
      }
    ])
  );
  assert(document.body.textContent.includes('6,230 found in this root'), 'Discovery count missing');
  assert(!document.body.textContent.includes('12m'), 'Unknown discovery kept a stale estimate');
  assert(
    !document.querySelector('[role="progressbar"]').hasAttribute('aria-valuenow'),
    'Discovery claims a total'
  );
  await act(async () => listener([{ ...job, updatedAt: Date.now() - 20000 }]));
  assert(document.body.textContent.includes('Still working'), 'Delayed drive/file status missing');
  await act(async () =>
    listener([job, { ...job, id: 'second', kind: 'folders', phase: 'covers' }])
  );
  assert(
    document.querySelectorAll('.scan-progress-job').length === 2,
    'Overlapping scans overwrite each other'
  );
  await act(async () => root.render(<ScanProgress visible={false} />));
  assert(
    !document.querySelector('.scan-progress'),
    'Progress remains visible in a hidden player view'
  );
  await act(async () => listener([{ ...job, processed: 1350 }]));
  await act(async () => root.render(<ScanProgress visible />));
  assert(
    document.body.textContent.includes('1,350 of 8,400'),
    'Returning to a library view lost background scan updates'
  );
  await act(async () => listener([]));
  assert(!document.querySelector('.scan-progress'), 'Completion/failure left progress visible');
  await act(async () => root.unmount());
  assert(off, 'Progress subscription leaked');
  window.showScanProgressPreview = async () => {
    window.ipcApi.getScanProgress = async () => [job];
    document.body.style.cssText = 'margin:0;background:#101214;font-family:Segoe UI,sans-serif';
    const preview = createRoot(host);
    await act(async () => preview.render(<ScanProgress />));
    await new Promise((resolve) =>
      window.requestAnimationFrame(() => window.requestAnimationFrame(resolve))
    );
  };
  return [
    'PASS phase counts, elapsed time, approximate stage ETA and responsive panel',
    'PASS unknown totals, delayed-drive feedback, overlapping scans, completion cleanup and initial-response races'
  ];
})();
