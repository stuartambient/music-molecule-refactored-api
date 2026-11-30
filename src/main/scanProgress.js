import { randomUUID } from 'node:crypto';

// Bound IPC traffic; estimates describe the current stage, never unknown future work.
export function createScanReporter(send, now = Date.now) {
  let phase,
    scope,
    started,
    sent = -Infinity,
    samples = [];
  return (next) => {
    const time = now();
    const changed = next.phase !== phase || next.root !== scope;
    if (changed) {
      phase = next.phase;
      scope = next.root;
      started = time;
      samples = [{ time, count: 0 }];
    }
    if (!changed && time - sent < 250 && next.processed !== next.total) return;
    sent = time;
    const count = next.processed || 0;
    while (samples.length > 1 && samples[1].time < time - 30000) samples.shift();
    const first = samples[0],
      elapsed = (time - first.time) / 1000,
      processed = count - first.count;
    const estimate =
      Number.isFinite(next.total) && processed >= 3 && elapsed >= 1.5 && next.total > count
        ? Math.ceil(((next.total - count) * elapsed) / processed)
        : null;
    samples.push({ time, count });
    send({ ...next, phaseStartedAt: started, estimatedSeconds: estimate });
  };
}

export function createScanProgressHub(broadcast, now = Date.now) {
  const jobs = new Map();
  const snapshot = () => [...jobs.values()];
  const publish = () => broadcast(snapshot());
  return {
    snapshot,
    start(kind) {
      const id = randomUUID(),
        time = now();
      jobs.set(id, { id, kind, phase: 'starting', startedAt: time, updatedAt: time });
      publish();
      return id;
    },
    update(id, detail) {
      if (!jobs.has(id)) return;
      jobs.set(id, {
        ...jobs.get(id),
        ...(jobs.get(id).phase !== detail.phase
          ? { root: undefined, currentFile: undefined, rootIndex: undefined, rootCount: undefined }
          : {}),
        ...detail,
        id,
        updatedAt: now()
      });
      publish();
    },
    finish(id) {
      if (jobs.delete(id)) publish();
    }
  };
}
