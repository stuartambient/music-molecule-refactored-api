import { tagEditReason } from './tagEditing.js';

const fields = (group, definitions) =>
  definitions.map(([key, label, type = 'text']) => ({ key, label, type, group }));
export const singleTrackFields = [
  ...fields('Track', [
    ['title', 'Title'],
    ['performers', 'Performers'],
    ['album', 'Album'],
    ['albumArtists', 'Album artist'],
    ['year', 'Year', 'integer'],
    ['genres', 'Genres'],
    ['track', 'Track number', 'integer'],
    ['trackCount', 'Track count', 'integer'],
    ['disc', 'Disc number', 'integer'],
    ['discCount', 'Disc count', 'integer'],
    ['isCompilation', 'Compilation', 'checkbox']
  ]),
  ...fields('Credits', [
    ['performersRole', 'Performer roles'],
    ['composers', 'Composers'],
    ['conductor', 'Conductor'],
    ['remixedBy', 'Remixed by'],
    ['publisher', 'Publisher'],
    ['copyright', 'Copyright'],
    ['isrc', 'ISRC']
  ]),
  ...fields('Notes', [
    ['comment', 'Comment', 'multiline'],
    ['description', 'Description', 'multiline'],
    ['lyrics', 'Lyrics', 'multiline']
  ]),
  ...fields('Audio tags', [
    ['beatsPerMinute', 'Beats per minute', 'number'],
    ['encoder', 'Encoder'],
    ['encodedBy', 'Encoded by'],
    ['encoderSettings', 'Encoder settings'],
    ['replayGainAlbumGain', 'ReplayGain album gain', 'number'],
    ['replayGainAlbumPeak', 'ReplayGain album peak', 'number'],
    ['replayGainTrackGain', 'ReplayGain track gain', 'number'],
    ['replayGainTrackPeak', 'ReplayGain track peak', 'number']
  ])
];
export const singleTrackEditReason = tagEditReason;
export function singleTrackDraft(track) {
  return Object.fromEntries(
    singleTrackFields.map(({ key, type }) => [
      key,
      type === 'checkbox' ? (track[key] ? 1 : 0) : String(track[key] ?? '')
    ])
  );
}
export function singleTrackChanges(track, draft, artwork = '') {
  const original = singleTrackDraft(track),
    changes = {};
  for (const { key, type, label } of singleTrackFields) {
    const value = draft[key];
    if (String(value) === String(original[key])) continue;
    if (key === 'performersRole' && /\.mp3$/i.test(track.audiotrack)) continue;
    if (type === 'integer' || type === 'number') {
      if (String(value).trim() === '') {
        changes[key] = '-';
        continue;
      }
      const number = Number(value);
      if (
        !Number.isFinite(number) ||
        (type === 'integer' && (!Number.isInteger(number) || number < 0))
      )
        throw new Error(`Enter a valid ${label.toLowerCase()}.`);
      if (original[key] !== '' && number === Number(original[key])) continue;
      changes[key] = number;
    } else if (type === 'checkbox') changes[key] = value ? 1 : 0;
    else
      changes[key] =
        String(value).trim() === ''
          ? ['encoder', 'encodedBy', 'encoderSettings'].includes(key)
            ? ''
            : '-'
          : value;
  }
  if (artwork) changes['picture-location'] = artwork;
  return changes;
}
