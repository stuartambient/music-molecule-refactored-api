export const pageHelp = {
  menu: {
    title: 'Menu commands',
    paragraphs: [
      'These commands manage your catalog and app settings. Playing files directly does not require a catalog.'
    ],
    sections: [
      {
        title: 'Visualizer',
        text: 'Open Butterchurn to show visuals that respond to playback. Presets and automatic cycling are controlled inside its window. Where available, BeatDrop requires a separate optional package; it is not included in the Store app.'
      },
      {
        title: 'Settings…',
        text: 'Choose root music folders, startup page, scanning schedule, playback engine and output, display options, and themes. Each subfolder directly inside a root folder is treated as an album; tracks inside album folders and their subfolders are included when scanning.'
      },
      {
        title: 'Update folders and files',
        text: 'Scan your saved root folders for added and removed albums, then added and removed audio files. New tracks have their metadata read. Folder and file progress appear in turn, followed by one summary with both album and track additions and removals. Scheduled updates use the same sequence. This is not a full reread of tags for existing tracks; use Catalog report after editing tags in another program.'
      },
      {
        title: 'Update Covers',
        text: 'Look for local cover images for albums that have no catalog cover. Existing cover choices are kept. To replace one, use the album’s menu on Covers. This does not embed images into track tags.'
      },
      {
        title: 'Catalog report',
        text: 'Check catalog files for changes on disk and refresh metadata for files identified as changed. Review catalog entries updated, missing files, and bad or unreadable files, including known track errors. Some tag editors change the file’s modification time even when you leave a field unchanged. This report does not repair files or add new tracks.'
      }
    ]
  },
  covers: {
    title: 'Covers',
    paragraphs: [
      'Browse the albums in your catalog by their cover images. Use the size slider, sort controls, and search selector to adjust the view.',
      'Use an album’s menu to add its tracks to Playlist, choose a local cover, or search online. Album covers and images embedded inside individual tracks are separate.',
      'The missing-covers button shows albums without a cover. Refresh clears the current search and reloads Covers. Update covers fills missing catalog artwork; it does not replace your existing choices.'
    ]
  },
  tracks: {
    title: 'Lists / Tracks',
    paragraphs: [
      'Browse and search tracks in your catalog. Choose the search field to look for tracks or genres, and use the sort controls to change their order.',
      'The scroll-follow button brings the playing track into view as playback advances. Turn it off to browse without being pulled back to the current track.',
      'Widen the list to reveal duration, year and genre, followed by audio format, bitrate and sample rate, with more tag details at the widest sizes. Scroll horizontally to reach further columns; blank tags retain their place. The track menu includes metadata editing. To play files without adding them to the catalog, drop them into the player or Playlist instead.'
    ]
  },
  albums: {
    title: 'Lists / Albums',
    paragraphs: [
      'Use + to expand an album and see its tracks. You can keep several albums expanded at the same time.',
      'A track’s play button becomes a stop button while it plays. The active-track marker also distinguishes a paused selection. When an album-track preview finishes, it unloads and clears the player details and timeline.',
      'Use the + beside a track to add it to Playlist; click its checkmark to remove it again. Add an album’s tracks to Playlist from its menu. Switching views keeps your browsing position, with the current album-track selection taking priority when applicable.'
    ]
  },
  playlist: {
    title: 'Lists / Playlist',
    paragraphs: [
      'Open an M3U playlist, load liked tracks with the heart button (it stays marked and does not reload while that playlist is open), or drop audio files and folders here. Dropped tracks can play without being in the catalog.',
      'Save writes a playlist referencing the original file locations; it does not copy your music. Temporary entries can be saved, but cannot be liked until they are in the catalog.',
      'Use Shuffle playlist to randomize the current rows; click again to restore their previous order. Added tracks stay at the end when restoring, and removed tracks stay removed. Drag a track by its handle to set a manual order and turn shuffle off, or focus the handle and press Alt + Up or Down. Saving an M3U keeps the displayed order.',
      'Widen the list to reveal aligned tag and audio columns, and scroll horizontally for the remaining details. Clear empties Playlist. Removing the playing track advances to the next track when one is available. Adding files keeps playing or paused audio; when the player is idle, the added selection starts playing.'
    ]
  },
  tags: {
    title: 'Tags',
    paragraphs: [
      'Choose which catalog tracks to open in the tag editor. By Artists uses the Performers tag. By Genres uses genre values stored in the catalog.',
      'By Directories uses actual file locations rather than tags. Check a root folder to list its albums on the right, then select albums to load. Click the root-folder text itself to load all tracks in that root.',
      'The editor reads supported tags, lets you preview tracks and edit fields, and verifies saves. Use the save report to review files that still need attention.'
    ]
  },
  settings: {
    title: 'Settings',
    paragraphs: [
      'A root folder is a main folder containing music, such as D:\\Music. Each subfolder directly inside it is treated as an album, such as Artist - Album. Tracks in those album folders and their subfolders are included when scanning, so you do not need to add every album separately.',
      'Under Setup / Modify, browse for roots and save the music folders. Use Update folders and files from the hamburger menu to scan them. Scheduling can run updates automatically.',
      'Startup chooses the page shown when you open the app; it does not start playback. Playback selects the audio engine and output. Display controls always-on-top and hardware acceleration. Theme Preferences changes the app’s colors.',
      'Choosing mpv uses a separate audio engine with broader format support, including WAV (PCM), Ogg Vorbis, Opus, AAC and ALAC in M4A, and APE, alongside MP3 and FLAC. Select mpv for these additional formats, since playback through the built-in engine is more limited.',
      'mpv is recommended for more reliable gapless album playback. Enable the Gapless option in Playlist or Covers for continuous transitions between tracks; selecting mpv alone does not turn Gapless on. It also streams large tracks without loading the whole song into memory and lets you choose an audio output device.',
      'Removing a saved root removes the catalog entries no longer covered by another root, including their likes; it does not delete the music files. Keep separate backups of your music, playlists, and settings.'
    ]
  },
  'tag-editor': {
    title: 'Tag editor',
    paragraphs: [
      'Click a supported tag cell to edit it. Select several rows to apply common values in the editing panel, then use Save all to write pending edits.',
      'Audiotrack is the file path: you can select and copy its text, but changes to that field are not saved. Column preferences keep your chosen layout.',
      'Saved rows are refreshed from the catalog and stay in place until you sort again. Scans synchronize open tables; a removed file’s row and any unsaved edits are discarded.',
      'Save results distinguish tag writing from catalog refresh. Review files that still need attention, and use recheck or repair when offered. Stop playback before repairs if the file is in use. Keep separate music backups before bulk edits.'
    ]
  },
  'single-track': {
    title: 'Edit track metadata',
    paragraphs: [
      'Edit the fields for this track, then save. Changes go through the same tag-writing, verification, and catalog-refresh process as the table editor.',
      'Choose image embeds local artwork. Search online opens an external artwork service. Removing embedded artwork may still leave the player showing an image from the album folder.',
      'Read the save result before closing. A tag write can succeed while a catalog refresh needs another attempt. Some formats are experimental, and a file in use may need playback stopped before repair.'
    ]
  },
  'cover-search': {
    title: 'Cover search',
    paragraphs: [
      'Search the external artwork service with an artist and album. Choose a result to preview it, then use the preview’s context menu for available save actions.',
      'When opened from a track editor, the selected image is prepared for embedding when you save the track. Album-cover actions apply to the album’s folder artwork instead.',
      'Online searches send artist and album terms to the external service, whose images and filtering are outside Music Molecule’s control. You can choose a local image instead.'
    ]
  }
};
export function mainHelpTopic(state) {
  if (state.update) return 'settings';
  if (state.tagEditor) return 'tags';
  if (state.home) return 'covers';
  return state.listType === 'albums'
    ? 'albums'
    : state.listType === 'playlist'
      ? 'playlist'
      : 'tracks';
}
