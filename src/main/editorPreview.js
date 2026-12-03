// Each editor owns a separate player; its commands never reach the main queue.
export function createEditorPreviews({ createService, getCatalog, getPreferences }) {
  const entries = new Map();
  function release(sender) {
    const entry = entries.get(sender);
    if (!entry) return Promise.resolve();
    entries.delete(sender);
    sender.removeListener('destroyed', entry.release);
    sender.removeListener('render-process-gone', entry.release);
    sender.removeListener('did-start-navigation', entry.navigation);
    return Promise.resolve(entry.service.close()).catch(() => {});
  }
  return {
    async load(sender, config) {
      const track = getCatalog()
        .prepare('SELECT track_id, audiotrack FROM "audio-tracks" WHERE audiotrack = ?')
        .get(config.path);
      if (!track) throw new Error('The preview track must belong to the catalog.');
      let entry = entries.get(sender);
      if (!entry) {
        const service = createService();
        entry = {
          service,
          release: () => {
            void release(sender);
          }
        };
        entry.navigation = (event) => {
          if (event.isMainFrame && !event.isSameDocument) entry.release();
        };
        entries.set(sender, entry);
        sender.once('destroyed', entry.release);
        sender.once('render-process-gone', entry.release);
        sender.on('did-start-navigation', entry.navigation);
        service.on('state', (snapshot) => {
          if (entries.get(sender) === entry && !sender.isDestroyed())
            sender.send('editor-preview-state', snapshot);
        });
      }
      return entry.service.load(
        {
          sessionId: config.sessionId,
          index: 0,
          source: 'albumTracksActive',
          gapless: false,
          startTime: 0,
          volume: config.volume,
          audioDevice: getPreferences().mpvAudioDevice || 'auto'
        },
        [{ ...track, track_id: 'editor-preview' }]
      );
    },
    control(sender, command) {
      return (
        entries.get(sender)?.service.control(command.sessionId, command.operation, command.value) ??
        Promise.resolve({ ok: false, cancelled: true })
      );
    },
    stop(sender, sessionId) {
      return (
        entries.get(sender)?.service.stop(sessionId) ??
        Promise.resolve({ ok: false, cancelled: true })
      );
    },
    close() {
      return Promise.all([...entries.keys()].map(release));
    }
  };
}
