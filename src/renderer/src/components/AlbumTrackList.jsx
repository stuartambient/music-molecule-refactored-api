import { useEffect, useRef, useState } from 'react';
import { GiPlayButton } from 'react-icons/gi';
import { FaStop } from 'react-icons/fa';
import { HiPlusSm, HiCheck } from 'react-icons/hi';
import { useAudioPlayer } from '../mainAudioContext';
import { requestMusicTracks } from '../utility/musicRequests';
import TrackProblemBadge from './TrackProblemBadge';
import { getTrackProblem } from '../utility/trackProblems';
import { trackNumber } from '../utility/albumTrackOrder';
import { selectedTrackIndex } from '../utility/listSelection';

function AlbumTrack({ track, index, tracks, albumPath }) {
  const { state, dispatch } = useAudioPlayer();
  const [adding, setAdding] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const inPlaylist = state.playlistTracks.some((entry) => entry.track_id === track.track_id);
  const active = state.activeList === 'albumTracksActive' && state.playbackAlbumPath === albumPath;
  const selection = state.listSelections?.albumTracksActive;
  const current =
    active && !selection?.completed && state.playbackTrack?.track_id === track.track_id;
  const canStop = current && !state.playbackError;
  const selected =
    !selection?.completed &&
    selection?.albumPath === albumPath &&
    selectedTrackIndex(state, 'albumTracksActive', tracks) === index;
  const problem = getTrackProblem(state, track);
  const title = track.title || track.audiotrack;
  const disc = trackNumber(track.disc);
  const number = trackNumber(track.track);
  const count = trackNumber(track.trackCount);

  const addTrack = async () => {
    if (adding) return;
    if (inPlaylist) {
      dispatch({ type: 'remove-track', id: track.track_id });
      return;
    }
    setAdding(true);
    try {
      const available = await requestMusicTracks(
        'prepare-music-tracks',
        [{ tracks: [track] }],
        dispatch,
        'Add track to Playlist',
        () => mounted.current
      );
      if (mounted.current && available?.length) {
        dispatch({ type: 'track-to-playlist', playlistTracks: available });
      }
    } finally {
      if (mounted.current) setAdding(false);
    }
  };

  return (
    <li
      className={`albumtrack${current ? ' is-current' : ''}${selected && active ? ' is-selected' : ''}${selected && !active ? ' is-remembered' : ''}`}
      data-selected={selected || undefined}
      data-track-id={track.track_id}
      data-playback-problem={problem ? true : undefined}
    >
      <span className="album-track-number">
        {disc ? `Disc ${disc} · ` : ''}
        {number || index + 1}
        {count ? ` / ${count}` : ''}
      </span>
      <button
        type="button"
        className={`album-track-play${selected && !active ? ' selection-play' : ''}`}
        title={`${canStop ? 'Stop' : problem ? 'Retry' : 'Play'} ${title}`}
        aria-label={`${canStop ? 'Stop' : problem ? 'Retry' : 'Play'} ${title}`}
        aria-current={current ? 'true' : undefined}
        onClick={() =>
          canStop
            ? dispatch({
                type: 'stop-album-track',
                trackId: track.track_id,
                albumPath,
                request: state.playbackRequest
              })
            : dispatch({
                type: 'select-track',
                track,
                index,
                queue: tracks,
                list: 'albumTracksActive',
                albumPath,
                play: true,
                resume: selected && !active
              })
        }
      >
        {canStop ? <FaStop aria-hidden="true" /> : <GiPlayButton aria-hidden="true" />}
        <span className="album-track-label">
          <span className="album-track-title">{title}</span>
          <TrackProblemBadge track={track} />
        </span>
      </button>
      <button
        type="button"
        className="album-add-track"
        onClick={addTrack}
        disabled={adding}
        aria-busy={adding}
        aria-pressed={inPlaylist}
        aria-label={inPlaylist ? `Remove ${title} from playlist` : `Add ${title} to playlist`}
        title={
          inPlaylist
            ? 'Remove track from playlist'
            : adding
              ? 'Adding to playlist…'
              : 'Add track to playlist'
        }
      >
        {inPlaylist ? <HiCheck aria-hidden="true" /> : <HiPlusSm aria-hidden="true" />}
      </button>
    </li>
  );
}

export default function AlbumTrackList({ tracks, albumPath }) {
  return tracks.map((track, index) => (
    <AlbumTrack
      key={track.track_id}
      track={track}
      index={index}
      tracks={tracks}
      albumPath={albumPath}
    />
  ));
}
