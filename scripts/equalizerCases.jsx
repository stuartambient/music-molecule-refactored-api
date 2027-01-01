/* global window, document, HTMLInputElement, HTMLSelectElement, Event, setTimeout, getComputedStyle */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import Equalizer from '../src/renderer/src/Equalizer';
import EqualizerButton from '../src/renderer/src/components/EqualizerButton';
import '../src/renderer/src/style/Extras.css';
import { createEqualizerStore } from '../src/main/equalizerStore.js';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw Error(message);
};
let preferences = {},
  fail = false,
  engine = 'mpv';
const listeners = new Set();
const snapshot = async () => ({
  settings: await store.read(),
  engine,
  theme: 'basic',
  available: true
});
const store = createEqualizerStore({
  getPreferences: async () => preferences,
  savePreferences: async (patch) => {
    if (fail) return false;
    preferences = { ...preferences, ...patch };
    return true;
  },
  apply: async () => {},
  onChange: (settings) =>
    listeners.forEach((callback) => callback({ settings, engine, theme: 'basic', available: true }))
});
window.ipcApi = {
  on: (_channel, callback) => {
    listeners.add(callback);
    return () => listeners.delete(callback);
  },
  openEqualizer: async () => {},
  getEqualizer: snapshot,
  updateEqualizer: async (command) => {
    await store.update(command);
    return snapshot();
  }
};
const root = createRoot(document.getElementById('root'));
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 180));
  });
const button = (text) =>
  [...document.querySelectorAll('button')].find((node) => node.textContent === text);
const change = (element, value) =>
  act(async () => {
    const prototype =
      element instanceof HTMLSelectElement
        ? HTMLSelectElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
const click = (element) => act(async () => element.click());
window.equalizerTests = (async () => {
  await act(async () => root.render(<Equalizer />));
  await settle();
  assert(
    document.querySelectorAll('input[type=range]').length === 11,
    'Ten bands and preamp were not rendered'
  );
  assert(document.querySelector('input[type=checkbox]').checked === false, 'EQ started enabled');
  assert(
    document.querySelector('.equalizer-enable').textContent.trim() === 'Enable equalizer',
    'Checkbox label must describe enabling the EQ'
  );
  await click(document.querySelector('input[type=checkbox]'));
  await settle();
  assert(preferences.equalizer.enabled === true, 'Enable choice did not persist');
  assert(
    document.querySelector('.equalizer-enable').textContent.trim() === 'Enable equalizer',
    'Checkbox label changed meaning when checked'
  );
  await change(document.querySelector('[aria-label="500 Hz band"]'), '4');
  await settle();
  assert(preferences.equalizer.bands[4] === 4, 'Band adjustment was not persisted');
  await change(document.querySelector('[aria-label="Preamp"]'), '-4');
  await settle();
  await change(document.querySelector('[aria-label="Preset name"]'), 'My headphones');
  await click(button('Save'));
  await settle();
  assert(preferences.equalizer.presets[0]?.name === 'My headphones', 'Custom name was not saved');
  await click(button('Reset to flat'));
  await settle();
  assert(
    preferences.equalizer.enabled === true &&
      preferences.equalizer.bands.every((value) => value === 0),
    'Reset changed bypass or failed to flatten'
  );
  await change(document.querySelector('select'), 'My headphones');
  await settle();
  assert(
    preferences.equalizer.preamp === -4 && preferences.equalizer.bands[4] === 4,
    'Saved preset was not recalled'
  );
  assert(button('Replace'), 'Existing preset does not explicitly say Replace');
  fail = true;
  await change(document.querySelector('[aria-label="500 Hz band"]'), '2');
  await settle();
  assert(
    document.querySelector('[role=alert]')?.textContent.includes('could not be saved'),
    'Failed preference write was hidden'
  );
  assert(preferences.equalizer.bands[4] === 4, 'Failed preference write replaced the stored curve');
  fail = false;
  await change(document.querySelector('[aria-label="500 Hz band"]'), '3');
  await settle();
  await click(button('Replace'));
  await settle();
  assert(
    preferences.equalizer.presets.length === 1 && preferences.equalizer.presets[0].bands[4] === 3,
    'Replace duplicated or lost the preset'
  );
  await click(button('Delete'));
  await settle();
  assert(
    preferences.equalizer.presets.length === 0 && preferences.equalizer.bands[4] === 3,
    'Delete changed the current curve'
  );
  engine = 'builtin';
  listeners.forEach((callback) =>
    callback({ settings: preferences.equalizer, engine, theme: 'theme-1', available: true })
  );
  await settle();
  assert(
    document.querySelector('.equalizer-status').textContent.includes('Choose mpv'),
    'Built-in engine did not explain that EQ requires mpv'
  );
  const rect = document.querySelector('.equalizer-page').getBoundingClientRect();
  for (const slider of document.querySelectorAll('input[type=range]')) {
    const box = slider.getBoundingClientRect();
    assert(
      box.width > 0 && box.height > 70 && box.left >= rect.left && box.right <= rect.right,
      'Equalizer slider is clipped'
    );
  }
  assert(
    document.documentElement.scrollWidth <= window.innerWidth,
    'Equalizer needs horizontal scrolling'
  );
  assert(
    document.documentElement.scrollHeight <= window.innerHeight + 2,
    'Equalizer is taller than its starting window: ' +
      JSON.stringify({
        viewport: window.innerHeight,
        height: document.documentElement.scrollHeight,
        children: [...document.querySelector('.equalizer-page').children].map((node) => ({
          name: node.className,
          height: node.getBoundingClientRect().height
        }))
      })
  );
  // The EQ window is no longer mounted; its saved effect still appears on the player button.
  await act(async () => root.render(<EqualizerButton />));
  await settle();
  const icon = () => document.querySelector('.equalizer-button');
  assert(
    icon().title === 'Equalizer — Off' && !icon().classList.contains('is-enabled'),
    'Built-in engine must not show active EQ'
  );
  const publish = async (patch) =>
    act(async () => {
      const value = {
        settings: preferences.equalizer,
        engine: 'mpv',
        available: true,
        error: '',
        ...patch
      };
      listeners.forEach((callback) => callback(value));
    });
  await publish({});
  assert(
    icon().title === 'Equalizer — On' && icon().classList.contains('is-enabled'),
    'Closed EQ window lost its active indicator'
  );
  await click(icon());
  assert(icon().classList.contains('is-enabled'), 'Opening EQ must not toggle its effect');
  for (const theme of ['basic', 'theme-1', 'theme-2']) {
    document.documentElement.className = theme;
    const activeColor = getComputedStyle(icon()).color;
    await publish({ settings: { ...preferences.equalizer, enabled: false } });
    assert(
      icon().title === 'Equalizer — Off' && !icon().classList.contains('is-enabled'),
      'Disable did not clear the icon'
    );
    assert(
      activeColor !== getComputedStyle(icon()).color,
      'Active icon has no distinct color in ' + theme
    );
    await publish({});
  }
  await publish({ engine: 'builtin' });
  assert(
    !icon().classList.contains('is-enabled') && preferences.equalizer.enabled,
    'Engine change lost the saved enabled choice'
  );
  await publish({ available: false });
  assert(!icon().classList.contains('is-enabled'), 'Unavailable mpv shows active EQ');
  await publish({ error: 'EQ failed' });
  assert(!icon().classList.contains('is-enabled'), 'Failed EQ shows active indicator');
  await act(async () => root.render(<Equalizer />));
  await settle();
  return [
    'PASS equalizer enable, live controls, named save/replace/recall/delete, failure feedback, engine explanation and window fit',
    'PASS permanent enable label; player indicator follows saved EQ/engine state independently of its window, with themed highlight'
  ];
})();
