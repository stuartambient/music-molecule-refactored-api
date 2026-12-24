function createVisualizerSwitch({
  milkdrop,
  beatdrop,
  transition = async () => () => {},
  onStatus = () => {}
}) {
  const targets = { milkdrop, beatdrop };
  let active,
    presentation,
    closed = false,
    generation = 0,
    queue = Promise.resolve(),
    dismiss;
  function open(kind, toggle = false) {
    if (!targets[kind]) return Promise.reject(new Error('Unknown visualizer.'));
    if (closed) return Promise.reject(new Error('Music Molecule is closing.'));
    const request = ++generation;
    const report = (stage) => {
      try {
        onStatus({ kind, request, stage });
      } catch {
        /* Status reporting must not interrupt switching. */
      }
    };
    report('requested');
    const operation = queue.then(async () => {
      if (closed || request !== generation) return;
      const target = targets[kind];
      if (toggle && target.isOpen()) {
        presentation = (await target.presentation?.()) || presentation;
        await target.stop();
        if (active === kind) active = undefined;
        return false;
      }
      if (active === kind && target.isOpen()) {
        await target.open();
        return;
      }
      const previous =
        active || Object.keys(targets).find((key) => key !== kind && targets[key].isOpen());
      const outgoing = previous ? targets[previous] : undefined;
      report('capturing');
      const captured = await outgoing?.capture?.().catch(() => undefined);
      presentation = captured?.presentation || presentation;
      if (closed || request !== generation) return;
      if (captured?.cover)
        dismiss = await transition(captured, kind, () => closed || request !== generation).catch(
          () => () => {}
        );
      try {
        // No target engine or analysis starts until every other visualizer has stopped.
        report('stopping previous visualizer');
        await Promise.all(
          Object.keys(targets)
            .filter((key) => key !== kind)
            .map((key) => targets[key].stop())
        );
        active = undefined;
        if (closed || request !== generation) return;
        report('opening');
        await target.open(presentation);
        if (closed || request !== generation) {
          await target.stop();
          return;
        }
        report('ready');
        active = kind;
        presentation = (await target.presentation?.()) || presentation;
      } catch (error) {
        report('failed: ' + error.message);
        await target.stop().catch(() => {});
        if (!closed && request === generation && outgoing) {
          try {
            await outgoing.open(presentation);
            active = previous;
          } catch {
            /* Preserve the original error for the caller. */
          }
        }
        if (!closed && request === generation) throw error;
      } finally {
        dismiss?.();
        dismiss = undefined;
      }
    });
    queue = operation.catch(() => {});
    return operation;
  }
  async function close() {
    closed = true;
    generation++;
    dismiss?.();
    dismiss = undefined;
    await Promise.all([milkdrop.close(), beatdrop.close()]);
    await queue;
  }
  return { open, toggle: (kind) => open(kind, true), close };
}
module.exports = { createVisualizerSwitch };
