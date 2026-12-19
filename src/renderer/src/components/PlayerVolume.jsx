import { useAudioPlayer } from '../mainAudioContext';
import useSliderDrag from '../hooks/useSliderDrag';

const PlayerVolume = () => {
  const { state } = useAudioPlayer();
  const drag = useSliderDrag((value) => {
    state.audioRef.current.volume = Math.round(value * 1000) / 1000;
  });
  return (
    <div className="volume-outline" title="Volume" aria-label="Volume" {...drag}>
      <div className="volumebar" style={{ width: `${state.volume * 100}%` }} />
    </div>
  );
};

export default PlayerVolume;
