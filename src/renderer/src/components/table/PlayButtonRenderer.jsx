import { CiPlay1, CiPause1 } from 'react-icons/ci';
import { useAudio } from './audioContext';
import './styles/PlayButtonRenderer.css';

const PlayButtonRenderer = (props) => {
  const { currentTrack, isPlaying, isPaused, playTrack } = useAudio();
  const track = props.node.data.audiotrack;

  const playing = currentTrack === track && isPlaying;
  const paused = currentTrack === track && isPaused;
  const label = playing
    ? 'Pause track preview'
    : paused
      ? 'Resume track preview'
      : 'Play track preview';

  const handleClick = () => {
    playTrack(track);
  };

  /*   const handleStopClick = () => {
    stopTrack();
  }; */

  return (
    <button
      type="button"
      className={`playButton${paused ? ' preview-paused' : ''}`}
      onClick={handleClick}
      aria-label={label}
      title={label}
    >
      {playing ? (
        <CiPause1 alt="Pause" className="playIcon" />
      ) : (
        <CiPlay1 alt="Play" className="playIcon" />
      )}
    </button>
  );
};

export default PlayButtonRenderer;
