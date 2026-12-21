export const startupPages = [
  ['automatic', 'Automatic (Covers / first-time setup)'],
  ['covers', 'Covers'],
  ['player', 'Player'],
  ['tracks', 'Lists / Tracks'],
  ['albums', 'Lists / Albums'],
  ['playlist', 'Lists / Playlist'],
  ['compact', 'Compact player'],
  ['tags', 'Tags'],
  ['settings', 'Settings']
];
export const isStartupPage = (value) => startupPages.some(([id]) => id === value);
export const normalizeStartupPage = (value) => (isStartupPage(value) ? value : 'automatic');
export function startupNavigation(value) {
  const selected = normalizeStartupPage(value);
  const page = selected === 'automatic' ? 'covers' : selected;
  return {
    home: page === 'covers',
    update: page === 'settings',
    tagEditor: page === 'tags',
    player: ['player', 'tracks', 'albums', 'playlist', 'compact'].includes(page),
    library: ['tracks', 'albums', 'playlist'].includes(page),
    minimalmode: page === 'compact',
    miniModePlaylist: false,
    listType: page === 'albums' ? 'albums' : page === 'playlist' ? 'playlist' : 'files',
    setup: page === 'settings' ? 'setup' : ''
  };
}
export function initialNavigation(roots, counts, preferences = {}) {
  const empty = typeof counts?.tracks === 'number' ? counts.tracks === 0 : roots.length === 0;
  const hasChoice =
    isStartupPage(preferences?.startupPage) && preferences.startupPage !== 'automatic';
  return {
    navigation: startupNavigation(
      hasChoice ? preferences.startupPage : empty ? 'settings' : 'covers'
    ),
    showWelcome: empty && !hasChoice
  };
}
