import { useAudioPlayer } from '../mainAudioContext';
import Item from './Item';

export default function SearchPlaybackTrack({ track }) {
  const { state } = useAudioPlayer();
  return (
    <section className="search-playback-track" aria-label="Current track outside current results">
      <div className="search-playback-heading">
        <strong>{state.pause ? 'Paused' : 'Now playing'}</strong>
        <span>Outside current results</span>
      </div>
      <Item
        type="files"
        track={track}
        id={track.track_id}
        href={track.track_id}
        divId={track.track_id + '--item-div'}
        className="item active"
        isSelected
        data-val={-1}
        artist={track.performers || 'not available'}
        title={track.title || track.audiotrack}
        album={track.album || 'not available'}
        onTrackSelect={(event) => event.preventDefault()}
      />
    </section>
  );
}
