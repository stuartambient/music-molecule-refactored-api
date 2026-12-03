const playlistExtensions = '{m3u,PLS,XSPF,.WVX,CONF,ASX,IFO,CUE}';
// Catalog discovery extensions. M4A covers both AAC and ALAC; Ogg/OGA may
// contain Vorbis or Opus. Acceptance here does not imply tag-writing support.
const audioExtensions = [
  '.mp3',
  '.flac',
  '.wav',
  '.ogg',
  '.oga',
  '.opus',
  '.m4a',
  '.aac',
  '.ape',
  '.dsf'
];
const fileExtensions = `{${audioExtensions.map((extension) => extension.slice(1)).join(',')}}`;
// Preserve the broader set already accepted as temporary dropped tracks.
const droppedAudioExtensions = [
  ...audioExtensions,
  '.aif',
  '.aiff',
  '.wma',
  '.wv',
  '.mka',
  '.mp4',
  '.ac3',
  '.dff',
  '.mpc',
  '.tta'
];
export { playlistExtensions, audioExtensions, fileExtensions, droppedAudioExtensions };
