let presetCatalog = [],
  presetState,
  chosenPreset = '',
  filterTimer;
const presetList = document.querySelector('#preset-list'),
  search = document.querySelector('#preset-search');
function filterPresets() {
  const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches = presetCatalog.filter((p) =>
    words.every((word) => (p.name + ' ' + p.group).toLowerCase().includes(word))
  );
  const visible = matches.slice(0, 200);
  const chosen = presetCatalog.find((p) => p.id === chosenPreset);
  if (!words.length && chosen && !visible.some((p) => p.id === chosen.id)) visible.unshift(chosen);
  const fragment = document.createDocumentFragment();
  for (const preset of visible) {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = preset.name + ' · ' + preset.group;
    option.title = option.textContent;
    fragment.append(option);
  }
  presetList.replaceChildren(fragment);
  if (chosenPreset) presetList.value = chosenPreset;
  document.querySelector('#preset-count').textContent =
    matches.length > 200
      ? `Showing 200 of ${matches.length.toLocaleString()} matches — narrow your search`
      : `${matches.length.toLocaleString()} preset${matches.length === 1 ? '' : 's'}`;
  document.querySelector('#load-preset').disabled =
    !presetState?.ready || presetState?.busy || !presetList.value;
}
search.oninput = () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(filterPresets, 120);
};
presetList.onchange = () => {
  chosenPreset = presetList.value;
  document.querySelector('#load-preset').disabled =
    !presetState?.ready || presetState?.busy || !presetList.value;
};
function loadChosen() {
  if (presetList.value) window.preview.selectPreset(presetList.value);
}
document.querySelector('#load-preset').onclick = loadChosen;
presetList.ondblclick = loadChosen;
presetList.onkeydown = (event) => {
  if (event.key === 'Enter') loadChosen();
};
function settings() {
  const input = document.querySelector('#preset-seconds');
  if (input.reportValidity())
    window.preview.presetSettings({
      auto: document.querySelector('#auto-presets').checked,
      seconds: Number(input.value)
    });
}
document.querySelector('#auto-presets').onchange = settings;
document.querySelector('#preset-seconds').onchange = settings;
window.preview.onPresetCatalog?.((value) => {
  presetCatalog = value;
  filterPresets();
});
window.preview.onPresets?.((value) => {
  presetState = value;
  if (!chosenPreset) {
    chosenPreset = value.selectedId;
    filterPresets();
  }
  document.querySelector('#current-preset').textContent = `Selected: ${value.name}`;
  document.querySelector('#current-preset').title = value.group;
  document.querySelector('#next').disabled = !value.ready || value.busy;
  document.querySelector('#load-preset').disabled = !value.ready || value.busy || !presetList.value;
  document.querySelector('#auto-presets').checked = value.auto;
  if (document.activeElement !== document.querySelector('#preset-seconds'))
    document.querySelector('#preset-seconds').value = value.seconds;
  document.querySelector('#auto-status').textContent = !value.auto
    ? 'Automatic cycling is off.'
    : !value.playing
      ? 'Automatic cycling waits while MM is paused.'
      : `Changes every ${value.seconds} seconds of playback.`;
  document.querySelector('#preset-message').textContent = value.error || '';
});
window.preview.onPresetError?.((message) => {
  document.querySelector('#preset-message').textContent = message;
});
document.querySelector('.presets-controls').onkeydown = (event) => {
  if (event.key === 'Escape') {
    event.stopPropagation();
    document.querySelector('.presets-controls').open = false;
    document.querySelector('.presets-controls summary').focus();
  }
};
document.addEventListener('pointerdown', (event) => {
  const controls = document.querySelector('.presets-controls');
  if (controls.open && !controls.contains(event.target)) controls.open = false;
});
window.preview.ready();
