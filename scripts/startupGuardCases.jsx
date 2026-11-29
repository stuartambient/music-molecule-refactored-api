/* global window, document */
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { StartupGuard } from '../src/renderer/src/StartupGuard';
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
window.startupGuardTests = (async () => {
  const results = [];
  for (const code of ['CATALOG_SCHEMA_TOO_NEW', 'CATALOG_MIGRATION_FAILED']) {
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    let repairs = 0,
      restores = 0;
    window.ipcApi = {
      on: () => () => {},
      dbCheck: async () => ({
        ok: false,
        repairable: false,
        code,
        error: 'Fixture catalog update explanation'
      }),
      dbRepair: async () => {
        repairs++;
        return { fixed: false };
      },
      dbRestore: async () => {
        restores++;
        return { restored: false };
      }
    };
    await act(async () =>
      root.render(
        <React.StrictMode>
          <StartupGuard>
            <p>Normal app</p>
          </StartupGuard>
        </React.StrictMode>
      )
    );
    assert(
      host.textContent.includes('Fixture catalog update explanation'),
      'Protected failure explanation is missing'
    );
    assert(repairs === 0 && restores === 0, 'Schema failures invoked repair or restore');
    assert(
      !host.querySelector('button'),
      'Protected schema failure offers destructive recovery actions'
    );
    assert(!host.textContent.includes('Normal app'), 'App opened an incompatible catalog');
    await act(async () => root.unmount());
    host.remove();
    results.push(`PASS ${code}: explanation shown without automatic repair or restore`);
  }
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  let repairs = 0;
  window.ipcApi = {
    on: () => () => {},
    dbCheck: async () => ({ ok: false, error: 'Fixture corruption' }),
    dbRepair: async () => {
      repairs++;
      return { fixed: false, error: 'Restore required' };
    }
  };
  await act(async () => root.render(<StartupGuard>Normal app</StartupGuard>));
  assert(
    repairs === 1 && host.querySelector('button').textContent.includes('Restore'),
    'Ordinary corruption recovery was removed'
  );
  await act(async () => root.unmount());
  host.remove();
  results.push('PASS ordinary corruption retains its existing repair/restore flow');
  return results;
})();
