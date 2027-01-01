const operations = (channels) =>
  Object.fromEntries(
    channels.map((channel) => [
      channel.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()),
      channel
    ])
  );
const contract = (invoke, send, events) => ({
  invoke: operations(invoke),
  send: operations(send),
  events
});

export const ipcContracts = {
  main: contract(
    [
      'db-check',
      'mpv-status',
      'mpv-audio-devices',
      'mpv-load',
      'mpv-control',
      'mpv-update-queue',
      'mpv-stop',
      'artwork-view',
      'open-equalizer',
      'get-equalizer',
      'update-equalizer',
      'hide-equalizer',
      'set-attached-equalizer',
      'open-butterchurn',
      'toggle-butterchurn',
      'get-roots',
      'update-roots',
      'pick-folder',
      'get-folder-path',
      'update-catalog',
      'get-scan-progress',
      'update-meta',
      'update-covers',
      'get-tracks',
      'get-albums',
      'get-album-tracks',
      'check-track-availability',
      'prepare-music-tracks',
      'prepare-dropped-files',
      'get-cover',
      'update-like',
      'is-liked',
      'total-tracks-stat',
      'artists-by-num-tracks',
      'get-tracks-by-category',
      'distinct-directories',
      'check-for-open-table',
      'get-albums-by-root',
      'genres-stat',
      'open-playlist',
      'explorer-open-ready',
      'load-explorer-files',
      'load-liked-tracks',
      'save-playlist',
      'get-covers',
      'set-shuffled-tracks-array',
      'get-shuffled-tracks',
      'show-album-cover-menu',
      'get-album-cover-choices',
      'select-album-cover',
      'pick-album-cover',
      'show-text-input-menu',
      'show-child',
      'open-track-editor',
      'get-preferences',
      'get-display-settings',
      'restart-application',
      'save-preferences'
    ],
    [
      'companion-lists-state',
      'window-action',
      'screen-mode',
      'clear-table',
      'show-context-menu',
      'open-album-folder',
      'visualizer-frame',
      'update-tray-playback'
    ],
    [
      'companion-lists-action',
      'companion-lists-hidden',
      'companion-lists-loading',
      'visualizer-visibility',
      'equalizer-state',
      'attached-equalizer-hidden',
      'playlist-load-progress',
      'explorer-open',
      'mpv-state',
      'tray-playback-command',
      'mpv-audio-devices-changed',
      'mpv-output-notice',
      'album-menu',
      'context-menu-command',
      'hamburger-menu-command',
      'main-theme-updated',
      'track-like-removed',
      'track-liked',
      'tracks-loaded',
      'catalog-changed',
      'catalog-tracks-updated',
      'scan-progress',
      'update-complete',
      'update-error',
      'updated-tags',
      'window-closed'
    ]
  ),
  lists: contract(
    [
      'get-album-tracks',
      'prepare-music-tracks',
      'prepare-dropped-files',
      'check-track-availability',
      'open-playlist',
      'load-liked-tracks',
      'save-playlist',
      'get-preferences',
      'update-like',
      'is-liked',
      'show-text-input-menu'
    ],
    [
      'companion-lists-ready',
      'companion-lists-action',
      'companion-lists-hide',
      'companion-lists-dock',
      'companion-lists-maximize',
      'show-context-menu',
      'open-album-folder'
    ],
    ['companion-lists-state', 'playlist-load-progress']
  ),
  equalizer: contract(['get-equalizer', 'update-equalizer', 'close-attached-equalizer'], [], ['equalizer-state']),
  visualizer: contract(
    ['get-visualizer-state', 'get-butterchurn-preset', 'set-butterchurn-preset'],
    ['visualizer-action', 'visualizer-style', 'visualizer-ready'],
    ['visualizer-state']
  ),
  tray: contract(
    ['get-tray-playback'],
    ['tray-playback-command', 'tray-popup-hover'],
    ['tray-playback-state']
  ),
  recovery: contract(
    ['db-check', 'db-repair', 'db-restore'],
    ['recovery-complete', 'app-restart'],
    ['recovery-error']
  ),
  editor: contract(
    [
      'get-preferences-sync',
      'get-preferences',
      'get-tag-artwork',
      'editor-preview-load',
      'editor-preview-control',
      'editor-preview-stop',
      'get-pending-tag-saves',
      'get-tag-repair-backups',
      'save-preferences',
      'show-child',
      'update-tags',
      'retry-tag-saves',
      'forget-tag-save',
      'rescan-track-error',
      'rebuild-track-tags',
      'repair-track-tags',
      'restore-track-backup',
      'select-image-from-folder'
    ],
    ['child-ready', 'tag-data-loaded', 'tag-load-started', 'show-context-menu'],
    [
      'editor-preview-state',
      'context-menu-command',
      'for-submit-form',
      'theme-preferences-updated',
      'form-menu-command',
      'rescanned-track',
      'catalog-rows-changed',
      'reset-table',
      'save-image-folder',
      'send-to-child',
      'updated-tags'
    ]
  ),
  cover: contract(
    ['download-file'],
    ['child-ready', 'show-context-menu'],
    ['context-menu-command', 'send-to-child', 'download-completed', 'download-failed']
  ),
  'tag-cover': contract(
    ['download-tag-image'],
    ['child-ready', 'show-context-menu'],
    ['context-menu-command', 'send-to-child', 'download-completed', 'download-failed']
  )
};

export function canRequest(role, direction, channel) {
  return Object.values(ipcContracts[role]?.[direction] || {}).includes(channel);
}
