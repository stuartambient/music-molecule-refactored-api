// A row-data event may belong to a reset or an older selection. Acknowledge only
// the matching rows, after the browser has had an opportunity to paint them.
export function createEditorLoadReceipt(notify, schedule, onReady = () => {}) {
  let pending;
  return {
    receive(requestId, rows) {
      pending = { requestId, rows };
    },
    reset() {
      pending = null;
    },
    applied(rows) {
      const receipt = pending;
      if (!receipt || receipt.rows !== rows || receipt.scheduled) return;
      receipt.scheduled = true;
      schedule(() => {
        if (pending !== receipt) return;
        onReady(receipt.rows);
        schedule(() => {
          if (pending !== receipt) return;
          pending = null;
          if (receipt.requestId) notify(receipt.requestId);
        });
      });
    }
  };
}
