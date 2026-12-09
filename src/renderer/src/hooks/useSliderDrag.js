import { useRef } from 'react';

// Keep a slider gesture attached even when the pointer leaves its narrow track.
export default function useSliderDrag(update, onDragging = () => {}) {
  const pointer = useRef(null);
  const change = (event) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0) update(Math.max(0, Math.min(1, (event.clientX - left) / width)));
  };
  const finish = (event) => {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    onDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    onPointerDown(event) {
      if (event.button !== 0 || pointer.current !== null) return;
      event.preventDefault();
      pointer.current = event.pointerId;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch (error) {
        // Synthetic events or a pointer already cancelled by the OS have no active ID.
        if (error.name !== 'NotFoundError') throw error;
      }
      onDragging(true);
      change(event);
    },
    onPointerMove(event) {
      if (pointer.current === event.pointerId) change(event);
    },
    onPointerUp(event) {
      if (pointer.current !== event.pointerId) return;
      change(event);
      finish(event);
    },
    onPointerCancel: finish,
    onLostPointerCapture: finish
  };
}
