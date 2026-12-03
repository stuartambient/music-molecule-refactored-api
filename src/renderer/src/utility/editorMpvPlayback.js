import { MpvPlayback } from './mpvPlayback.js';

export class EditorMpvPlayback extends MpvPlayback {
  constructor(path, volume, api) {
    const track = { track_id: 'editor-preview', audiotrack: path };
    const callbacks = {
      onMetadata() {},
      onVolume() {},
      onSeeking() {},
      onEnded() {},
      onTransition() {},
      onError() {}
    };
    super({
      track,
      queue: [track],
      index: 0,
      source: 'albumTracksActive',
      gapless: false,
      volume,
      callbacks,
      api: {
        on: (_name, receive) => api.on('editor-preview-state', receive),
        mpvLoad: ({ sessionId, volume }) => api.editorPreviewLoad({ sessionId, path, volume }),
        mpvControl: (command) => api.editorPreviewControl(command),
        mpvStop: (sessionId) => api.editorPreviewStop(sessionId)
      }
    });
    callbacks.onError = () => this.emit('error');
  }
  async play() {
    await super.play();
    if (!this.failed && !this.disposed && this.wantsPlayback) this.emit('play');
  }
  pause() {
    super.pause();
    this.emit('pause');
  }
  receive(snapshot) {
    if (this.disposed || snapshot.sessionId !== this.sessionId) return;
    super.receive(snapshot);
    if (typeof snapshot.paused === 'boolean' && !this.failed && !this.ended) {
      this.wantsPlayback = !snapshot.paused;
      this.emit(snapshot.paused ? 'pause' : 'play');
    }
  }
}
