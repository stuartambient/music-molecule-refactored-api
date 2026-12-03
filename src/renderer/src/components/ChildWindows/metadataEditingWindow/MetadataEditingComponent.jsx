import AGGrid from '../../table/AGGrid';
import TrackMetadataCard from '../../TrackMetadataCard';
import './style.css';

const MetadataEditingApp = () => (window.singleTrackEditor ? <TrackMetadataCard /> : <AGGrid />);

export default MetadataEditingApp;
