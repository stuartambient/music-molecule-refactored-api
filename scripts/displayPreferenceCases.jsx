import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import DisplayPreferences from '../src/renderer/src/components/DisplayPreferences';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => { if (!value) throw new Error(message); };
const checkbox = () => document.getElementById('hardware-acceleration');
const alwaysOnTop = () => document.getElementById('main-window-always-on-top');
const restartButton = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Restart Music Molecule');
window.runCases = async () => {
  const element = document.getElementById('root');
  const root = createRoot(element);
  let saved = { enabled: true, runningEnabled: true, restartRequired: false, mainWindowAlwaysOnTop: false };
  let failSave = false, restarts = 0;
  window.ipcApi = {
    getDisplaySettings: async () => saved,
    savePreferences: async (patch) => {
      const keys = Object.keys(patch);
      assert(keys.length === 1 && ['hardwareAcceleration', 'mainWindowAlwaysOnTop'].includes(keys[0]),
        'Must save only the changed display setting');
      if (failSave) return false;
      saved = keys[0] === 'hardwareAcceleration'
        ? { ...saved, enabled: patch.hardwareAcceleration,
            restartRequired: patch.hardwareAcceleration !== saved.runningEnabled }
        : { ...saved, mainWindowAlwaysOnTop: patch.mainWindowAlwaysOnTop };
      return true;
    },
    restartApplication: async () => { restarts++; return { ok: false, message: 'Close tag editors first.' }; }
  };
  const render = async () => act(async () => { root.render(<DisplayPreferences />); });
  const click = async (target) => act(async () => { target.click(); });
  await render();
  assert(checkbox().checked && !restartButton(), 'Initial acceleration default should be on without a restart prompt');
  assert(!alwaysOnTop().checked, 'Always-on-top should default off');
  await click(alwaysOnTop());
  assert(alwaysOnTop().checked && saved.mainWindowAlwaysOnTop && !restartButton(),
    'Always-on-top should persist immediately without requesting a restart');
  failSave = true;
  await click(alwaysOnTop());
  assert(alwaysOnTop().checked && saved.mainWindowAlwaysOnTop,
    'Failed always-on-top save should keep the previous choice');
  assert(document.querySelector('[role=alert]'), 'Failed always-on-top save must be visible');
  failSave = false;
  await click(checkbox());
  assert(!checkbox().checked && restartButton(), 'Saved disable should offer restart');
  await click(restartButton());
  assert(restarts === 1 && document.querySelector('[role=alert]').textContent.includes('Close tag editors'),
    'Blocked restart must report why');
  assert(!restartButton().disabled, 'Blocked restart must allow retry');
  await click(checkbox());
  assert(checkbox().checked && !restartButton(), 'Reverting to current session should remove restart prompt');
  failSave = true;
  await click(checkbox());
  assert(checkbox().checked && !restartButton(), 'Failed save must keep the persisted value');
  assert(document.querySelector('[role=alert]'), 'Failed save must be visible');
  failSave = false;
  await click(checkbox());
  await act(async () => { root.unmount(); });
  const next = createRoot(element);
  await act(async () => { next.render(<DisplayPreferences />); });
  assert(!checkbox().checked && restartButton(), 'Pending restart must survive leaving and reopening settings');
  assert(alwaysOnTop().checked, 'Always-on-top choice must survive reopening settings');
  await click(alwaysOnTop());
  assert(!alwaysOnTop().checked && !saved.mainWindowAlwaysOnTop && restartButton(),
    'Disabling always-on-top must preserve the separate pending acceleration restart');
  return { passed: 10 };
};
