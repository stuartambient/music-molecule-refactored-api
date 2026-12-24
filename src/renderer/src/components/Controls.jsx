import { useAudioPlayer } from '../mainAudioContext';
import { FaHeart, FaBackward, FaForward, FaRandom } from 'react-icons/fa';
import { GiPauseButton, GiPlayButton } from 'react-icons/gi';
import { AiFillHome } from 'react-icons/ai';
/* import Icon1 from '../assets/icon_1.png'; */
import '../style/Controls.css';

const Controls = ({ handlePlayerControls }) => {
  const { state /* , dispatch  */ } = useAudioPlayer();
  const likeLabel = state.playbackTrack?.temporary
    ? 'Temporary track — scan its folder to add it to the catalog'
    : state.isLiked
      ? 'Remove like'
      : 'Like track';
  const controlsClassNames = () => {
    if (state.player && !state.minimalmode) {
      return 'controls';
    }
    if (state.minimalmode) {
      return `controls controls--minimalmode ${state.mainTheme}`;
    }
    if (state.home) {
      return 'controls controls-home';
    }
  };

  const shuffleButtonClassName = () => {
    if (state.tracksShuffle && state.listType === 'files') {
      return 'btn on';
    }
    if (state.playlistShuffle && state.listType === 'playlist') {
      return 'btn on';
    } else {
      return 'btn';
    }
  };
  return (
    <ul className={controlsClassNames()}>
      <li
        className={state.isLiked && state.active ? 'btn likeBtn isliked' : 'btn likeBtn'}
        id="like"
        aria-disabled={state.playbackTrack?.temporary || undefined}
        title={likeLabel}
        aria-label={likeLabel}
        onClick={handlePlayerControls}
      >
        <FaHeart />
      </li>

      {state.pause ? (
        <li
          className={state.active ? 'btn btn-blink' : 'btn'}
          id="pauseplay"
          title="Play"
          aria-label="Play"
          onClick={handlePlayerControls}
        >
          <GiPlayButton />
        </li>
      ) : (
        <li
          className={state.active ? 'btn btn-blink' : 'btn'}
          id="pauseplay"
          title="Pause"
          aria-label="Pause"
          onClick={handlePlayerControls}
        >
          <GiPauseButton />
        </li>
      )}
      <li
        className="btn"
        id="backward"
        title="Previous track"
        aria-label="Previous track"
        onClick={handlePlayerControls}
      >
        <FaBackward />
      </li>

      <li
        className="btn"
        id="forward"
        title="Next track"
        aria-label="Next track"
        onClick={handlePlayerControls}
      >
        <FaForward />
      </li>
      {(state.listType === 'files' || state.listType === 'playlist') && (
        <li
          className={shuffleButtonClassName()}
          id="shuffle"
          title={
            state.listType === 'playlist'
              ? state.playlistShuffle
                ? 'Turn off shuffle — restore playlist order'
                : 'Shuffle playlist'
              : state.tracksShuffle
                ? 'Turn off shuffle'
                : 'Shuffle tracks'
          }
          aria-label={
            state.listType === 'playlist'
              ? state.playlistShuffle
                ? 'Turn off shuffle — restore playlist order'
                : 'Shuffle playlist'
              : state.tracksShuffle
                ? 'Turn off shuffle'
                : 'Shuffle tracks'
          }
          aria-disabled={
            (state.listType === 'playlist' &&
              (state.playlistLoading ||
                (!state.playlistShuffle && state.playlistTracks.length < 2))) ||
            undefined
          }
          onClick={(event) => {
            if (
              state.listType === 'playlist' &&
              (state.playlistLoading || (!state.playlistShuffle && state.playlistTracks.length < 2))
            )
              return;
            handlePlayerControls(event);
          }}
        >
          <FaRandom />
        </li>
      )}
      {!state.minimalmode && !state.home && (
        <li
          className={state.library ? 'btn on' : 'btn'}
          id="playlist"
          title={state.library ? 'Hide Lists' : 'Show Lists'}
          aria-label={state.library ? 'Hide Lists' : 'Show Lists'}
          onClick={handlePlayerControls}
        >
          <AiFillHome />
        </li>
      )}
    </ul>
  );
};

export default Controls;
