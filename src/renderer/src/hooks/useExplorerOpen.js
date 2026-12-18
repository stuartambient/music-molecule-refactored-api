import { useEffect, useRef } from 'react';
import { createExplorerOpenController } from '../utility/explorerOpen.js';
export default function useExplorerOpen(state, dispatch, ready, beforeOpen) {
  const current = useRef(state),
    before = useRef(beforeOpen);
  current.current = state;
  before.current = beforeOpen;
  useEffect(() => {
    if (!ready) return;
    const controller = createExplorerOpenController({
      getState: () => current.current,
      dispatch,
      load: (id) => window.ipcApi.loadExplorerFiles(id),
      beforeOpen: () => before.current()
    });
    const off = window.ipcApi.on('explorer-open', (request) => void controller.open(request));
    window.ipcApi
      .explorerOpenReady()
      .catch((error) => console.error('Explorer launch setup failed:', error));
    return () => {
      controller.dispose();
      off();
    };
  }, [ready, dispatch]);
}
