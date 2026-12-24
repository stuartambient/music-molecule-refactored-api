import { useEffect, useRef, useState } from 'react';
import { movedPlaylistOrder } from '../utility/playlistOrder.js';
const mime = 'application/x-music-molecule-playlist-row';
export default function usePlaylistReorder(tracks, dispatch, disabled = false) {
  const drag = useRef(null);
  const [over, setOver] = useState(null);
  const finish = () => {
    drag.current = null;
    setOver(null);
  };
  useEffect(() => {
    drag.current = null;
    setOver(null);
  }, [tracks, disabled]);
  const eligible = (event) =>
    !disabled &&
    drag.current?.tracks === tracks &&
    Array.from(event.dataTransfer.types).includes(mime);
  function move(from, target, after = false) {
    dispatch({
      type: 'playlist-reorder',
      expectedPlaylist: tracks,
      order: movedPlaylistOrder(tracks.length, from, target, after)
    });
  }
  return {
    over,
    disabled,
    start(index, event) {
      if (disabled) {
        event.preventDefault();
        return;
      }
      event.stopPropagation();
      drag.current = { from: index, tracks };
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(mime, String(index));
      const row = event.currentTarget.closest('[data-playlist-row]');
      if (row) event.dataTransfer.setDragImage?.(row, 12, 12);
    },
    finish,
    key(index, event) {
      if (event.altKey && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
        event.preventDefault();
        event.stopPropagation();
        const direction = event.key === 'ArrowUp' ? -1 : 1;
        if (index + direction >= 0 && index + direction < tracks.length)
          move(index, index + direction, direction > 0);
      }
    },
    row(index) {
      return {
        'data-playlist-row': index,
        'data-drop-side': over?.index === index ? (over.after ? 'after' : 'before') : undefined,
        onDragOver(event) {
          if (!eligible(event)) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          const bounds = event.currentTarget.getBoundingClientRect();
          const after = event.clientY > bounds.top + bounds.height / 2;
          setOver((current) =>
            current?.index === index && current.after === after ? current : { index, after }
          );
          const scroller = event.currentTarget.closest('[data-virtuoso-scroller]');
          if (scroller) {
            const rect = scroller.getBoundingClientRect();
            if (event.clientY < rect.top + 36) scroller.scrollTop -= 18;
            else if (event.clientY > rect.bottom - 36) scroller.scrollTop += 18;
          }
        },
        onDrop(event) {
          if (!eligible(event)) return;
          event.preventDefault();
          event.stopPropagation();
          const from = drag.current.from;
          const bounds = event.currentTarget.getBoundingClientRect();
          move(from, index, event.clientY > bounds.top + bounds.height / 2);
          finish();
        }
      };
    }
  };
}
