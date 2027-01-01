import { useLayoutEffect, useEffect, useRef } from 'react';

export default function useAttachedEqualizer(active, layoutKey, onClose) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!window.ipcApi.setAttachedEqualizer) return;
    return window.ipcApi.on('attached-equalizer-hidden', () => close.current());
  }, []);
  useLayoutEffect(() => {
    const api = window.ipcApi;
    if (!api.setAttachedEqualizer) return;
    const hidden = { visible: false, left: 0, top: 0, width: 300 };
    if (!active) {
      void api.setAttachedEqualizer(hidden).catch(() => {});
      return;
    }
    const player = document.querySelector('.audio-player');
    if (!player) return;
    let frame;
    const measure = () => {
      const bounds = player.getBoundingClientRect();
      if (bounds.width > 0)
        void api
          .setAttachedEqualizer({
            visible: true,
            left: bounds.left,
            top: bounds.bottom,
            width: bounds.width
          })
          .catch((error) => console.error('Unable to position EQ:', error));
    };
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(update);
    observer.observe(player);
    window.addEventListener('resize', update);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', update);
      void api.setAttachedEqualizer(hidden).catch(() => {});
    };
  }, [active, layoutKey]);
}
