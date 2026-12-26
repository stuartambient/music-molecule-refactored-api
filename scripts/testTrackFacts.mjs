import assert from 'node:assert/strict';
import { test } from 'node:test';
import { trackFacts } from '../src/renderer/src/utility/trackFacts.js';
test('catalog units produce readable duration, bitrate and sample rate', () => {
  const facts = trackFacts({
    duration: 3661000,
    audioSampleRate: 96000,
    audioBitrate: 1411,
    genres: 'Electronic, Ambient',
    year: 2024,
    track: 3,
    trackCount: 9,
    disc: 1,
    discCount: 2,
    audiotrack: 'C:/Music/a.flac'
  });
  assert.deepEqual(facts.primary, [
    ['Duration', '1:01:01'],
    ['Year', '2024'],
    ['Genre', 'Electronic, Ambient']
  ]);
  assert.deepEqual(facts.audio, [
    ['Format', 'FLAC'],
    ['Bitrate', '1411 kbps'],
    ['Sample rate', '96 kHz']
  ]);
  assert.deepEqual(
    facts.extended.filter(([label]) => ['Track', 'Disc'].includes(label)),
    [
      ['Track', '3 / 9'],
      ['Disc', '1 / 2']
    ]
  );
  assert.equal(trackFacts({ duration: 61500, audioSampleRate: 44100 }).primary[0][1], '1:01');
  assert.equal(trackFacts({ audioSampleRate: 44100 }).audio[2][1], '44.1 kHz');
});
test('unknown facts stay empty and array tags remain readable', () => {
  assert(trackFacts().primary.every(([, value]) => value === ''));
  assert.equal(trackFacts({ genres: ['Ambient', 'Drone'] }).primary[2][1], 'Ambient, Drone');
  assert.equal(trackFacts({ duration: -1, audioBitrate: NaN }).audio[1][1], '');
});
