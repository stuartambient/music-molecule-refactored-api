// Catalog duration is milliseconds; sample rate is Hz and bitrate is kbps.
export function trackFacts(track = {}) {
  const text = (value) =>
    Array.isArray(value)
      ? value.filter(Boolean).join(', ')
      : typeof value === 'string'
        ? value.trim()
        : '';
  const positive = (value) =>
    Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
  const duration = positive(track.duration);
  const seconds = duration === null ? null : Math.floor(duration / 1000);
  const time =
    seconds === null
      ? ''
      : seconds >= 3600
        ? `${Math.floor(seconds / 3600)}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
        : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const rate = positive(track.audioSampleRate);
  const bitrate = positive(track.audioBitrate);
  const year = positive(track.year);
  const extension = track.audiotrack?.split('.').pop()?.toUpperCase();
  const codec = text(track.codecs);
  return {
    primary: [
      ['Duration', time],
      ['Year', year ? String(year) : ''],
      ['Genre', text(track.genres)]
    ],
    audio: [
      ['Format', codec || extension || ''],
      ['Bitrate', bitrate ? `${Math.round(bitrate)} kbps` : ''],
      ['Sample rate', rate ? `${Number((rate / 1000).toFixed(2))} kHz` : '']
    ],
    extended: [
      ['Album artist', text(track.albumArtists)],
      ['Composer', text(track.composers)],
      ['Conductor', text(track.conductor)],
      ['Publisher', text(track.publisher)],
      [
        'Track',
        positive(track.track)
          ? String(track.track) + (positive(track.trackCount) ? ` / ${track.trackCount}` : '')
          : ''
      ],
      [
        'Disc',
        positive(track.disc)
          ? String(track.disc) + (positive(track.discCount) ? ` / ${track.discCount}` : '')
          : ''
      ],
      ['BPM', positive(track.beatsPerMinute) ? String(track.beatsPerMinute) : ''],
      ['Location', track.audiotrack || '']
    ]
  };
}
