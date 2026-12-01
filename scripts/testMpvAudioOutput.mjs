import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EventEmitter } from 'node:events';
import { MpvService } from '../src/main/mpvService.js';
import { normalizeAudioDevices } from '../src/shared/audioOutput.js';
import { validateIpcArguments } from '../src/main/ipcValidation.js';
import { canRequest } from '../src/shared/ipcContract.js';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
const device = 'wasapi/{fixture-dac}';
class Client extends EventEmitter {
  calls = [];
  devices = [{ name: device, description: 'USB DAC' }];
  async start() {}
  async command(command) {
    this.calls.push(command);
    if (command[0] === 'get_property') return this.devices;
    if (this.rejectOutput) throw new Error('device unavailable');
    return null;
  }
}
test('mpv enumerates outputs without loading or starting a track, and validates native device IDs', async () => {
  const client = new Client(),
    service = new MpvService({ client });
  const outputs = await service.listAudioDevices();
  assert.deepEqual(outputs, [
    { name: 'auto', description: 'System default' },
    { name: device, description: 'USB DAC' }
  ]);
  assert.equal(service.session, null);
  assert.equal(await service.selectAudioOutput(device), false);
  assert.equal(service.outputDevice, device);
  assert.equal(client.calls.at(-1)[2], device);
  assert.equal(
    client.calls.some((command) => command[0] === 'loadfile'),
    false
  );
  assert.equal(await service.selectAudioOutput('wasapi/not-listed'), true);
  assert.equal(service.outputDevice, 'auto');
  client.rejectOutput = true;
  await assert.rejects(service.selectAudioOutput(device), (error) => error.kind === 'audio-output');
  assert.equal(
    client.calls.some((command) => command[2] === 'wasapi/not-listed'),
    false,
    'Unlisted ID reached mpv'
  );
});
test('a disconnected device falls back once, preserving session position and saved requested device', async () => {
  const client = new Client(),
    service = new MpvService({ client }),
    notices = [];
  service.session = { sessionId: 'active', audioDevice: device };
  service.outputDevice = device;
  service.state = { position: 38, paused: false, volume: 0.4 };
  service.on('audio-output-notice', (notice) => notices.push(notice));
  client.emit('event', { event: 'property-change', name: 'audio-device-list', data: [] });
  client.emit('event', { event: 'property-change', name: 'audio-device-list', data: [] });
  await service.mutations;
  assert.equal(service.outputDevice, 'auto');
  assert.equal(notices.length, 1);
  assert.equal(service.session.audioDevice, device);
  assert.deepEqual(service.state, { position: 38, paused: false, volume: 0.4 });
});
test('output changes preserve playback time and pause state without affecting built-in playback', () => {
  const track = { track_id: 'one', audiotrack: 'fixture.wav' };
  const state = {
    playbackBackend: 'mpv',
    playbackRequest: 4,
    active: 'one',
    activeList: 'playlistActive',
    playbackTrack: track,
    playlistTracks: [track],
    pause: false,
    listSelections: { playlistActive: { trackId: 'one', position: 18 } },
    trackProblems: {}
  };
  const changed = reducer(state, {
    type: 'set-mpv-audio-device',
    device,
    playbackSnapshot: { request: 4, position: 32 }
  });
  assert.equal(changed.playbackStartTime, 32);
  assert.equal(changed.playbackRequest, 5);
  assert.equal(changed.pause, false);
  assert.equal(changed.outputPreferenceRevision, 1);
  assert.equal(reducer(changed, { type: 'hydrate-mpv-audio-device', device: 'auto' }), changed);
  const builtin = reducer(
    { ...state, playbackBackend: 'builtin' },
    { type: 'set-mpv-audio-device', device }
  );
  assert.equal(builtin.playbackRequest, 4);
  const outputFailure = reducer(state, {
    type: 'playback-error',
    request: 4,
    error: { kind: 'audio-output', message: 'unplugged' }
  });
  assert.deepEqual(outputFailure.trackProblems, {});
});
test('only main can choose an output; malformed preferences and load IDs are rejected', () => {
  validateIpcArguments('save-preferences', [{ mpvAudioDevice: device }], 'main');
  for (const value of ['', ' ', 'x'.repeat(4097), 'bad\0device'])
    assert.throws(() =>
      validateIpcArguments('save-preferences', [{ mpvAudioDevice: value }], 'main')
    );
  assert.throws(() =>
    validateIpcArguments('save-preferences', [{ mpvAudioDevice: device }], 'editor')
  );
  assert.equal(canRequest('main', 'invoke', 'mpv-audio-devices'), true);
  assert.equal(canRequest('editor', 'invoke', 'mpv-audio-devices'), false);
  assert.deepEqual(
    normalizeAudioDevices([
      { name: 'auto', description: 'Duplicate' },
      null,
      { name: device, description: 'DAC' },
      { name: device, description: 'Duplicate' }
    ]).map((entry) => entry.name),
    ['auto', device]
  );
});
