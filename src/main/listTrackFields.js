// Display-only catalog fields shared by Tracks, liked tracks and M3U loading.
// Keep embedded pictures, lyrics and other large tag values out of paged lists.
export const listTrackFields = [
  'track_id',
  'like',
  'audiotrack',
  'performers',
  'title',
  'album',
  'duration',
  'year',
  'genres',
  'codecs',
  'audioBitrate',
  'audioSampleRate',
  'albumArtists',
  'composers',
  'conductor',
  'publisher',
  'track',
  'trackCount',
  'disc',
  'discCount',
  'beatsPerMinute'
].join(', ');
