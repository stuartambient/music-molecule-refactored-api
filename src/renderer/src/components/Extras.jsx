import EqualizerButton from './EqualizerButton';
import { useAudioPlayer } from '../mainAudioContext';
import { HiMiniBolt } from 'react-icons/hi2';
import { FaStop } from 'react-icons/fa';
import ButterchurnButton from './ButterchurnButton';
import '../style/Extras.css';

const Extras = ({ handlePlayerControls }) => {
  const { state /* , dispatch  */ } = useAudioPlayer();
  return (
    <ul className="extras">
      <li
        className="btn"
        id="stop"
        title="Stop playback"
        aria-label="Stop playback"
        onClick={handlePlayerControls}
      >
        <FaStop />
      </li>
      <li
        className="btn"
        id="miniplayer"
        title="Compact player"
        aria-label="Compact player"
        onClick={handlePlayerControls}
      >
        <HiMiniBolt />
      </li>
      {state.player && !state.library && !state.minimalmode && !state.home && (
        <li className="butterchurn-shortcut">
          <ButterchurnButton />
        </li>
      )}
      <li className="equalizer-shortcut">
        <EqualizerButton />
      </li>
      <li className={state.library ? 'library on' : 'library off'}>
        <p>library</p>
      </li>
      <li className={state.playlistShuffle || state.tracksShuffle ? 'shuffle on' : 'shuffle off'}>
        <p>shuffle</p>
      </li>
      {state.volume ? (
        <li className="volume on">
          <p>{state.volume.toFixed(3)}</p>
        </li>
      ) : (
        <li className="volume off">
          <p>{state.volume.toFixed(3)}</p>
        </li>
      )}
      <li className={state.seeking ? 'seeking on' : 'seeking off'}>
        <p>seeking</p>
      </li>
    </ul>
  );
};

export default Extras;
