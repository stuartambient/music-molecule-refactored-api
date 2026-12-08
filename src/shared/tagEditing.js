const stable = new Set(['mp3', 'flac']);
const experimental = new Set(['m4a', 'ogg', 'oga', 'opus', 'ape']);
const extension = (file = '') => /\.([^./\\]+)$/.exec(file)?.[1].toLowerCase() || '';
export const experimentalTagEditingHelp =
  'Experimental in Music Molecule. Some fields may not be supported by every format. Saves are reread and verified; failures appear in the save report. Test on copies first.';

export function tagEditingFormat(file) {
  const ext = extension(file);
  return { label: ext === 'oga' ? 'Ogg' : ext === 'ogg' ? 'Ogg' : ext.toUpperCase(),
    supported: stable.has(ext) || experimental.has(ext), experimental: experimental.has(ext) };
}

export function tagEditReason(track) {
  if (!track || track.temporary) return 'Add this track to the catalog before editing its tags.';
  if (!tagEditingFormat(track.audiotrack).supported)
    return 'Tag editing supports MP3 and FLAC, with experimental support for M4A, Ogg, Opus and APE. Other formats are read-only.';
  if (track.error)
    return 'This track has a Track Error. Recheck it successfully in Tags before editing.';
  return '';
}

export function tagEditingSummary(rows) {
  const trial = new Set(), readOnly = new Set();
  for (const row of rows) {
    const format = tagEditingFormat(row.audiotrack);
    if (format.experimental) trial.add(format.label);
    else if (!format.supported && format.label) readOnly.add(format.label);
  }
  return [trial.size ? `Experimental tag editing: ${[...trial].sort((a, b) => a.localeCompare(b)).join(', ')}.` : '',
    readOnly.size ? `Read-only formats: ${[...readOnly].sort((a, b) => a.localeCompare(b)).join(', ')}.` : ''].filter(Boolean).join(' ');
}
