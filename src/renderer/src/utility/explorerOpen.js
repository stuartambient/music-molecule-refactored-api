export function createExplorerOpenController({ getState, dispatch, load, beforeOpen = () => {} }) {
  let latest = 0,
    disposed = false,
    serial = Promise.resolve();
  return {
    dispose() {
      disposed = true;
      latest++;
    },
    open(request) {
      const append = request.mode === 'append';
      const revision = append ? latest : ++latest;
      const playback = getState().playbackRequest;
      const id = request.id;
      const current = () =>
        !disposed && (append || (revision === latest && getState().playbackRequest === playback));
      dispatch({
        type: 'music-notice',
        notice: {
          id,
          title: append ? 'Add to playlist' : 'Open music',
          message: 'Loading selected music…',
          busy: true
        }
      });
      const work = async () => {
        if (disposed) return;
        try {
          const result = await load(id);
          if (!current()) {
            if (!disposed) dispatch({ type: 'music-notice-result', id, notice: null });
            return;
          }
          if (result.tracks.length) {
            await beforeOpen();
            if (!current()) {
              if (!disposed) dispatch({ type: 'music-notice-result', id, notice: null });
              return;
            }
            dispatch({
              type: 'drop-tracks',
              tracks: result.tracks,
              mode: append ? 'append' : 'play',
              explorer: true,
              folders: result.folders === true
            });
          }
          dispatch({
            type: 'music-notice-result',
            id,
            notice:
              result.skippedCount || !result.tracks.length
                ? {
                    title: append ? 'Add to playlist' : 'Open music',
                    message: result.tracks.length
                      ? `${result.tracks.length} tracks loaded; ${result.skippedCount} files skipped.`
                      : 'No playable tracks were found. Your current playback and playlist were kept.',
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
              notice: current()
                ? {
                    title: append ? 'Add to playlist' : 'Open music',
                    message:
                      'The files could not be loaded. Your current playback and playlist were kept.',
                    examples: [{ path: '', message: error.message }]
                  }
                : null
            });
        }
      };
      serial = serial.then(work);
      return serial;
    }
  };
}
