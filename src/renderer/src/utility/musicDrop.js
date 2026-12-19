export function createMusicDropController({ getState, dispatch, prepare }) {
  let serial = Promise.resolve();
  let latest = 0;
  let disposed = false;
  return {
    dispose() {
      disposed = true;
      latest++;
    },
    drop(files, mode) {
      const revision = mode === 'append' ? latest : ++latest;
      const request = getState().playbackRequest;
      const id = crypto.randomUUID();
      dispatch({
        type: 'music-notice',
        notice: { id, title: 'Dropped music', message: 'Checking dropped files…', busy: true }
      });
      const work = async () => {
        if (disposed) return;
        try {
          const result = await prepare(files);
          if (disposed) return;
          const cancelled =
            mode === 'play' && (revision !== latest || getState().playbackRequest !== request);
          if (!cancelled && result.tracks.length)
            dispatch({ type: 'drop-tracks', tracks: result.tracks, mode });
          dispatch({
            type: 'music-notice-result',
            id,
            notice:
              !cancelled && result.skippedCount
                ? {
                    title: 'Dropped music',
                    message: `${result.tracks.length} tracks loaded; ${result.skippedCount} files skipped.`,
                    examples: result.examples,
                    entryCount: result.skippedCount
                  }
                : null
          });
        } catch (error) {
          if (!disposed)
            dispatch({
              type: 'music-notice-result',
              id,
              notice: {
                title: 'Dropped music',
                message:
                  'The files could not be loaded. Your current playback and playlist were kept.',
                examples: [{ path: '', message: error.message }]
              }
            });
        }
      };
      serial = serial.then(work);
      return serial;
    }
  };
}
