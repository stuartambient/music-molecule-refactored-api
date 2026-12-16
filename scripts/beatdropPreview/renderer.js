const canvas = document.querySelector('canvas'),
  context = canvas.getContext('2d', { alpha: false });
let playbackHeld = false,
  hasImage = false;
let image,
  frames = 0,
  since = performance.now();
window.previewStats = { frames: 0, width: 0, height: 0, fps: 0 };
let waitingFrames = [],
  drawRequest = null;
const receiveFrame = (frame) => {
  if (frame.error) {
    waitingFrames = [];
    if (drawRequest !== null) cancelAnimationFrame(drawRequest);
    drawRequest = null;
    document.querySelector('#waiting').textContent =
      frame.error + ' Use Restart to recover the visualizer; music can keep playing.';
    document.querySelector('#waiting').hidden = false;
    return;
  }
  if (!frame.width || !frame.height) {
    window.preview.painted({ drawMs: 0, epoch: frame.epoch });
    return;
  }
  const draw = (currentFrame, count = 1) => {
    const frame = currentFrame;
    const drawStarted = performance.now();
    if (frame.width && frame.height && (!playbackHeld || !hasImage)) {
      if (canvas.width !== frame.width || canvas.height !== frame.height) {
        canvas.width = frame.width;
        canvas.height = frame.height;
        image = context.createImageData(frame.width, frame.height);
      }
      image.data.set(
        frame.pixels instanceof ArrayBuffer ? new Uint8ClampedArray(frame.pixels) : frame.pixels
      );
      context.putImageData(image, 0, 0);
      hasImage = true;
      window.previewStats.sourceFrame = frame.sourceFrame;
      window.previewStats.frames++;
      window.previewStats.width = frame.width;
      window.previewStats.height = frame.height;
      document.querySelector('#waiting').hidden = true;
      frames++;
      if (performance.now() - since >= 1000) {
        window.previewStats.fps = (frames * 1000) / (performance.now() - since);
        frames = 0;
        since = performance.now();
      }
      document.querySelector('#status').textContent =
        `Live BeatDrop · ${frame.width} × ${frame.height} · ${window.previewStats.fps.toFixed(0)} fps`;
    }
    window.preview.painted({ drawMs: performance.now() - drawStarted, count, epoch: frame.epoch });
  };
  if (window.preview.framePacing === 'immediate') draw(frame);
  else {
    if (waitingFrames.length === 2) waitingFrames[1] = frame;
    else waitingFrames.push(frame);
    window.previewStats.maxQueued = Math.max(
      window.previewStats.maxQueued || 0,
      waitingFrames.length
    );
    if (drawRequest === null)
      drawRequest = requestAnimationFrame(() => {
        drawRequest = null;
        const count = waitingFrames.length;
        const latest = waitingFrames.at(-1);
        waitingFrames = [];
        draw(latest, count);
      });
  }
};
if (window.preview.frameTransport === 'transfer')
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.data?.type !== 'mm-preview-frame') return;
    const frame = event.data.frame;
    if (!frame || (frame.error && typeof frame.error !== 'string')) return;
    if (frame.error) {
      receiveFrame(frame);
      return;
    }
    if (frame.width === 0 && frame.height === 0 && !frame.pixels) {
      receiveFrame(frame);
      return;
    }
    if (
      !(frame.pixels instanceof ArrayBuffer) ||
      !Number.isInteger(frame.width) ||
      !Number.isInteger(frame.height) ||
      frame.width < 1 ||
      frame.height < 1 ||
      frame.width > 1280 ||
      frame.height > 720 ||
      frame.pixels.byteLength !== frame.width * frame.height * 4
    )
      return;
    receiveFrame(frame);
  });
else window.preview.onFrame(receiveFrame);

document.querySelector('#fullscreen').onclick = () => window.preview.fullscreen('toggle');
document.querySelector('#next').onclick = () => window.preview.next();
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.preview.fullscreen('exit');
});
document.querySelector('#sizing').onchange = (event) => {
  canvas.dataset.sizing = event.target.value;
};

window.preview.onSong((song) => {
  playbackHeld = song.freeze === true;
  const section = document.querySelector('.song-info');
  section.hidden = !song.title;
  document.querySelector('#song-title').textContent = song.title;
  document.querySelector('#song-title').title = song.title;
  document.querySelector('#song-artist').textContent = song.artist;
  document.querySelector('#song-status').textContent =
    {
      playing: 'Playing',
      paused: 'Paused',
      finished: 'Finished',
      error: 'Playback failed',
      idle: ''
    }[song.status] || '';
});

window.preview.onReset?.(() => {
  hasImage = false;
  waitingFrames = [];
  if (drawRequest !== null) cancelAnimationFrame(drawRequest);
  drawRequest = null;
  document.querySelector('#waiting').textContent = 'Connecting to live visuals…';
  document.querySelector('#waiting').hidden = false;
});
document.querySelector('#restart').onclick = () => window.preview.restart();
