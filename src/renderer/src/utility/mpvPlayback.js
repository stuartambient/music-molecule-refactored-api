const sameTrack = (a, b) => a?.track_id === b?.track_id && a?.audiotrack === b?.audiotrack;

export class MpvPlayback extends EventTarget {
  constructor({
    track,
    index,
    queue,
    source,
    gapless,
    audioDevice = 'auto',
    startTime = 0,
    volume = 1,
    callbacks,
    api = window.ipcApi
  }) {
    super();
    this.kind = 'mpv';
    this.api = api;
    this.callbacks = callbacks;
    this.sessionId = crypto.randomUUID();
    this.track = track;
    this.index = index;
    this.queue = queue;
    this.position = startTime;
    this.duration = NaN;
    this.readyState = false;
    this.wantsPlayback = false;
    this.disposed = false;
    this.ended = false;
    this.seeking = false;
    this.level = volume;
    this.unsubscribe = api.on('mpv-state', (snapshot) => this.receive(snapshot));
    this.ready = Promise.resolve(
      api.mpvLoad({
        sessionId: this.sessionId,
        ids: queue.map((entry) => entry.track_id),
        index,
        source,
        gapless: !!gapless,
        audioDevice,
        startTime,
        volume: this.level
      })
    )
      .then((result) => {
        if (this.disposed) return;
        if (!result?.ok && !result?.cancelled)
          throw Object.assign(
            new Error(result?.error?.message || 'mpv could not load this track.'),
            { kind: result?.error?.kind }
          );
        this.loaded = !!result?.ok;
      })
      .catch((error) => {
        if (!this.disposed)
          this.fail({ message: error.message, ...(error.kind ? { kind: error.kind } : {}) });
      });
  }
  emit(name) {
    if (!this.disposed) this.dispatchEvent(new Event(name));
  }
  isCurrent() {
    return !this.disposed;
  }
  get currentTime() {
    return this.position;
  }
  set currentTime(value) {
    if (!Number.isFinite(value)) return;
    this.position = Math.max(
      0,
      Math.min(Number.isFinite(this.duration) ? this.duration : Infinity, value)
    );
    this.seeking = true;
    this.pendingSeek = true;
    this.callbacks.onSeeking(true);
    this.emit('seeking');
    this.emit('timeupdate');
    void this.control('seek', this.position).then(() => {
      if (this.disposed) return;
      this.pendingSeek = false;
      this.seeking = false;
      this.callbacks.onSeeking(false);
      this.emit('seeked');
      this.emit('timeupdate');
    });
  }
  get paused() {
    return !this.wantsPlayback;
  }
  get volume() {
    return this.level;
  }
  set volume(value) {
    this.level = Math.max(0, Math.min(1, value));
    this.callbacks.onVolume(this.level);
    this.emit('volumechange');
    void this.control('volume', this.level);
  }
  getPosition() {
    return this.readyState ? (this.ended ? 0 : this.position) : undefined;
  }
  async control(operation, value) {
    await this.ready;
    if (this.disposed || !this.loaded) return;
    try {
      const result = await this.api.mpvControl({ sessionId: this.sessionId, operation, value });
      if (!result?.ok && !result?.cancelled)
        throw new Error(result?.error?.message || 'mpv playback command failed.');
    } catch (error) {
      if (!this.disposed) this.fail({ message: error.message });
    }
  }
  play() {
    this.wantsPlayback = true;
    return this.control('pause', false);
  }
  pause() {
    this.wantsPlayback = false;
    void this.control('pause', true);
  }
  fail(error) {
    if (this.failed) return;
    this.failed = true;
    this.wantsPlayback = false;
    this.error = error;
    this.callbacks.onError(error);
  }
  receive(snapshot) {
    if (this.disposed || snapshot.sessionId !== this.sessionId) return;
    const next = this.queue[snapshot.index];
    const changed =
      snapshot.trackId !== this.track.track_id ||
      (snapshot.index !== this.index &&
        this.entryKey &&
        snapshot.entryKey &&
        snapshot.entryKey !== this.entryKey);
    if (snapshot.entryKey) this.entryKey = snapshot.entryKey;
    if (!changed && !this.updatingQueue && next && sameTrack(next, this.track))
      this.index = snapshot.index;
    if (changed) {
      if (!next || next.track_id !== snapshot.trackId) return;
      this.track = next;
      this.index = snapshot.index;
      this.token = snapshot.entryKey;
      this.readyState = false;
      this.duration = NaN;
      this.position = 0;
      this.error = null;
      this.failed = false;
    }
    if (!this.pendingSeek && Number.isFinite(snapshot.position)) this.position = snapshot.position;
    if (Number.isFinite(snapshot.duration)) this.duration = snapshot.duration;
    if (Number.isFinite(snapshot.volume) && Math.abs(snapshot.volume - this.level) > 0.0005) {
      this.level = snapshot.volume;
      this.callbacks.onVolume(this.level);
      this.emit('volumechange');
    }
    if (snapshot.ended === false) this.ended = false;
    const becameReady = snapshot.ready && !this.readyState;
    if (snapshot.ready) this.readyState = true;
    if (changed) {
      if (snapshot.error) this.error = snapshot.error;
      this.callbacks.onTransition(this.track, this.index, this.token);
    } else if (snapshot.error) {
      this.fail(snapshot.error);
    }
    if (becameReady) {
      this.emit('loadedmetadata');
      if (!changed) this.callbacks.onMetadata();
    }
    this.emit('timeupdate');
    if (snapshot.type === 'ended' && !this.ended) {
      this.ended = true;
      this.wantsPlayback = false;
      this.emit('ended');
      this.callbacks.onEnded();
    }
  }
  adopt(track, index, token, callbacks) {
    if (!token || token !== this.token || index !== this.index || !sameTrack(track, this.track))
      return false;
    this.callbacks = callbacks;
    if (this.readyState) this.callbacks.onMetadata();
    if (this.error) {
      this.failed = false;
      this.fail(this.error);
    }
    return true;
  }
  updateQueue(queue, currentIndex) {
    const rebased =
      Number.isInteger(currentIndex) &&
      sameTrack(queue[currentIndex], this.track) &&
      currentIndex !== this.index;
    if (rebased) this.index = currentIndex;
    if (
      !rebased &&
      queue.length === this.queue.length &&
      queue.every((entry, index) => sameTrack(entry, this.queue[index]))
    ) {
      this.queue = queue;
      return;
    }
    this.queue = queue;
    // Keep at most one native update in flight. New loading batches supersede
    // pending updates, so mpv does not rebuild every intermediate queue.
    this.pendingQueue = { queue, index: this.index };
    if (this.updatingQueue) return;
    this.updatingQueue = true;
    void this.flushQueue();
  }
  async flushQueue() {
    try {
      await this.ready;
      while (!this.disposed && this.loaded && this.pendingQueue) {
        const { queue, index } = this.pendingQueue;
        this.pendingQueue = null;
        const result = await this.api.mpvUpdateQueue({
          sessionId: this.sessionId,
          ids: queue.map((entry) => entry.track_id),
          ...(Number.isInteger(index) && sameTrack(queue[index], this.track) ? { index } : {})
        });
        if (!result?.ok && !result?.cancelled)
          throw new Error(result?.error?.message || 'mpv could not update the queue.');
      }
    } catch (error) {
      if (!this.disposed) this.fail({ message: error.message });
    } finally {
      this.updatingQueue = false;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.unsubscribe?.();
    Promise.resolve(this.api.mpvStop(this.sessionId)).catch(() => {});
  }
}
