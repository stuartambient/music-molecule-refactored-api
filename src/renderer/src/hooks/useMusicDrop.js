import { useEffect, useRef, useState } from 'react';
import { createMusicDropController } from '../utility/musicDrop.js';

export default function useMusicDrop(state, dispatch) {
  const current = useRef(state);
  current.current = state;
  const controller = useRef(null);
  const [target, setTarget] = useState(null);
  useEffect(() => {
    const instance = createMusicDropController({
      getState: () => current.current,
      dispatch,
      prepare: (files) => window.ipcApi.dropMusicFiles(files)
    });
    controller.current = instance;
    // Prevent the browser from navigating to a dropped file outside either target.
    const prevent = (event) => {
      event.preventDefault();
    };
    window.addEventListener('dragover', prevent);
    window.addEventListener('drop', prevent);
    return () => {
      instance.dispose();
      window.removeEventListener('dragover', prevent);
      window.removeEventListener('drop', prevent);
    };
  }, [dispatch]);
  const findTarget = (event) => event.target.closest?.('[data-music-drop]')?.dataset.musicDrop;
  return {
    target,
    onDragOver(event) {
      if (!Array.from(event.dataTransfer.types).includes('Files')) return;
      event.preventDefault();
      const next = findTarget(event);
      event.dataTransfer.dropEffect = next ? 'copy' : 'none';
      setTarget(next || null);
    },
    onDragLeave(event) {
      if (!event.currentTarget.contains(event.relatedTarget)) setTarget(null);
    },
    onDrop(event) {
      event.preventDefault();
      setTarget(null);
      const mode = findTarget(event);
      const files = Array.from(event.dataTransfer.files);
      if (mode && files.length)
        void controller.current?.drop(files, mode === 'player' ? 'play' : 'append');
    }
  };
}
