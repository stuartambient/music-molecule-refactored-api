// A row-data event may belong to a reset or an older selection. Acknowledge only
// the matching rows, after the browser has had an opportunity to paint them.
export function createEditorLoadReceipt(notify, schedule) {
  let pending;
  return {
    receive(requestId, rows) {
      pending = requestId ? { requestId, rows } : null;
    },
    reset() {
      pending = null;
    },
    applied(rows) {
      const receipt = pending;
      if (!receipt || receipt.rows !== rows || receipt.scheduled) return;
      receipt.scheduled = true;
      schedule(() =>
        schedule(() => {
          if (pending !== receipt) return;
          pending = null;
          notify(receipt.requestId);
        })
      );
    }
  };
}
