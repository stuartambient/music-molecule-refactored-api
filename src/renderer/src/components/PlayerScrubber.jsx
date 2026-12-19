import { useState, useEffect } from 'react';
import useSliderDrag from '../hooks/useSliderDrag';
import { useAudioPlayer } from '../mainAudioContext';
import { convertDurationSeconds, convertCurrentTime, convertToSeconds } from '../hooks/useTime';

const PlayerScrubber = ({ cTime, setCTime }) => {
  const { state /* dispatch */ } = useAudioPlayer();
  const [isDragging, setIsDragging] = useState(false);
  const ratio = state.duration && cTime ? convertToSeconds(state.duration, cTime) : 0;
  const [dragRatio, setDragRatio] = useState(0);
  const drag = useSliderDrag((value) => {
    if (!state.duration) return;
    const duration = convertDurationSeconds(state.duration);
    if (!Number.isFinite(duration) || duration <= 0) return;
    state.audioRef.current.currentTime = value * duration;
    setDragRatio(value);
    setCTime(convertCurrentTime(state.audioRef.current));
  }, setIsDragging);

  useEffect(() => {
    const audio = state.audioRef.current;
    const update = () => {
      if (!isDragging) setCTime(convertCurrentTime(audio));
    };
    const clear = () => setCTime('00:00');
    for (const event of ['timeupdate', 'loadedmetadata', 'seeked'])
      audio.addEventListener(event, update);
    audio.addEventListener('emptied', clear);
    update();
    return () => {
      for (const event of ['timeupdate', 'loadedmetadata', 'seeked'])
        audio.removeEventListener(event, update);
      audio.removeEventListener('emptied', clear);
    };
  }, [state.audioRef, isDragging, setCTime]);

  return (
    <div
      className="seekbar-outline"
      id="waveform"
      title="Playback position"
      aria-label="Playback position"
      {...drag}
    >
      <div
        className="seekbar"
        style={{
          width: `${Math.max(0, Math.min(1, state.duration ? (isDragging ? dragRatio : ratio) : 0)) * 100}%`
        }}
      />
    </div>
  );
};

export default PlayerScrubber;
