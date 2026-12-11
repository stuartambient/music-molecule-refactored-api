// A save result may arrive after the user has made more edits in the grid.
export function reconcileTagSaveResult(undos, submitted, result) {
  const confirmed = new Set((result.passed || []).map((file) => file.track_id));
  const rebuilt = new Set(
    (result.outcomes || [])
      .filter((file) => file.success && file.operation === 'rebuild')
      .map((file) => file.track_id)
  );
  if (result.operation === 'rebuild') for (const id of confirmed) rebuilt.add(id);
  const repaired = new Set(
    (result.outcomes || [])
      .filter((file) => file.success && ['repair', 'read-recovery', 'restore'].includes(file.operation))
      .map((file) => file.track_id)
  );
  if (['repair', 'read-recovery', 'restore'].includes(result.operation))
    for (const id of confirmed) repaired.add(id);
  const remaining = undos.filter(
    (edit) =>
      !rebuilt.has(edit.rowId) &&
      !(submitted.has(edit) && confirmed.has(edit.rowId) && !repaired.has(edit.rowId))
  );
  const pending = new Map();
  for (const edit of remaining) {
    if (!pending.has(edit.rowId)) pending.set(edit.rowId, {});
    pending.get(edit.rowId)[edit.field] = edit.newValue;
  }
  const rows = (result.res?.files || []).map((row) => ({ ...row, ...pending.get(row.track_id) }));
  return { remaining, rows };
}
