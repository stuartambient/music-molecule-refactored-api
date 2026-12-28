/* global window, document, requestAnimationFrame, Event, MouseEvent */
/* eslint-disable react-refresh/only-export-components -- Standalone browser test harness. */
import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import HelpButton from '../src/renderer/src/components/HelpButton';
import CatalogWelcome from '../src/renderer/src/components/CatalogWelcome';
import StartupPreferences from '../src/renderer/src/components/StartupPreferences';
import { pageHelp } from '../src/renderer/src/utility/pageHelp';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const root = createRoot(document.getElementById('root'));
const render = (element) =>
  act(async () => {
    root.render(<React.StrictMode>{element}</React.StrictMode>);
    await nextFrame();
  });
const click = (element) =>
  act(async () => {
    element.click();
    await nextFrame();
  });
function WelcomeFixture() {
  const [open, setOpen] = useState(true);
  return (
    open && (
      <CatalogWelcome
        onClose={() => setOpen(false)}
        onChoose={(page) => {
          window.chosen = page;
          setOpen(false);
        }}
      />
    )
  );
}
window.runCases = async () => {
  const results = [];
  for (const theme of ['basic', 'theme-1']) {
    document.documentElement.className = theme;
    for (const [topic, help] of Object.entries(pageHelp)) {
      await render(<HelpButton key={topic} topic={topic} />);
      const trigger = document.querySelector('.page-help-button');
      trigger.focus();
      await click(trigger);
      const dialog = document.querySelector('dialog');
      assert(dialog?.open, topic + ' dialog failed to open');
      assert(dialog.querySelector('h2').textContent === help.title + ' help', 'Wrong help topic');
      assert(dialog.scrollWidth <= dialog.clientWidth + 2, 'Help overflows horizontally');
      await click(dialog.querySelector('button[aria-label="Close help"]'));
      assert(!document.querySelector('dialog'), 'Help failed to close');
      assert(document.activeElement === trigger, 'Help failed to restore focus');
    }
    await render(<HelpButton topic="covers" />);
    await click(document.querySelector('.page-help-button'));
    await act(async () =>
      document.querySelector('dialog').dispatchEvent(new Event('cancel', { cancelable: true }))
    );
    assert(!document.querySelector('dialog'), 'Escape/cancel did not dismiss help');
    await click(document.querySelector('.page-help-button'));
    await act(async () =>
      document
        .querySelector('dialog')
        .dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 0, clientY: 0 }))
    );
    assert(!document.querySelector('dialog'), 'Backdrop did not dismiss help');
    for (const [label, page] of [
      ['Set up music folders', 'settings'],
      ['Go to Player and Playlist', 'playlist']
    ]) {
      await render(<WelcomeFixture key={label} />);
      const dialog = document.querySelector('dialog');
      assert(
        dialog.open && dialog.textContent.includes('root folder'),
        'Welcome lacks root explanation'
      );
      await click(
        Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === label)
      );
      assert(
        window.chosen === page && !document.querySelector('dialog'),
        'Welcome choice did not navigate/close'
      );
    }
    results.push(
      theme +
        ': contextual help topics, focus return, cancel/backdrop and both welcome choices passed'
    );
  }
  let preference = { startupPage: 'albums' },
    failRead = false,
    failSave = false;
  const saves = [];
  window.ipcApi = {
    getPreferences: async () => {
      if (failRead) throw Error('offline');
      return preference;
    },
    savePreferences: async (patch) => {
      saves.push(patch);
      if (failSave) return false;
      preference = { ...preference, ...patch };
      return true;
    }
  };
  const select = () => document.querySelector('#startup-page');
  const change = async (value) =>
    act(async () => {
      select().value = value;
      select().dispatchEvent(new Event('change', { bubbles: true }));
      await nextFrame();
    });
  await render(<StartupPreferences key="success" />);
  assert(select().value === 'albums', 'Saved startup page not loaded');
  await change('playlist');
  assert(preference.startupPage === 'playlist' && saves.length === 1, 'Startup page not persisted');
  assert(
    [...select().options].some(
      (option) => option.value === 'compact' && option.textContent === 'Compact player'
    ),
    'Compact startup choice is missing'
  );
  await change('compact');
  assert(preference.startupPage === 'compact', 'Compact startup preference was not saved');
  await render(<StartupPreferences key="compact-reopen" />);
  assert(select().value === 'compact', 'Saved Compact startup preference was not restored');
  await change('playlist');
  failSave = true;
  await change('compact');
  assert(
    select().value === 'playlist' && document.querySelector('[role="alert"]'),
    'Failed save did not restore previous choice'
  );
  failRead = true;
  await render(<StartupPreferences key="failed-load" />);
  assert(
    select().disabled && document.querySelector('[role="alert"]'),
    'Read failure allowed overwriting unknown preference'
  );
  failRead = false;
  failSave = false;
  await click(document.querySelector('[role="alert"] button'));
  assert(!select().disabled && select().value === 'playlist', 'Preference reload did not recover');
  results.push(
    'Startup preference loading, save, failed-save rollback and read-error recovery passed'
  );
  await render(null);
  return results;
};
window.showWelcomePreview = async (theme) => {
  document.documentElement.className = theme;
  await render(<WelcomeFixture key={theme} />);
};
