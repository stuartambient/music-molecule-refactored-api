import TrackProblemBadge from './TrackProblemBadge';
import { trackFacts } from '../utility/trackFacts';
const Field = ({ label, value }) => (
  <span className="track-field" data-field={label} title={`${label}: ${value || 'Not available'}`}>
    <span className="track-field-label">{label}:</span>
    <span className="track-field-value">{value || '—'}</span>
  </span>
);
export default function TrackDetails({ artist, title, album, track }) {
  const facts = trackFacts(track);
  return (
    <>
      <span className="track-core">
        {[
          ['Artist', artist],
          ['Title', title],
          ['Album', album]
        ].map(([label, value]) => (
          <Field key={label} label={label} value={value} />
        ))}
      </span>
      {Object.entries(facts).map(([group, entries]) => (
        <span className={`track-facts track-facts--${group}`} key={group}>
          {entries.map(([label, value]) => (
            <Field key={label} label={label} value={value} />
          ))}
        </span>
      ))}
      <TrackProblemBadge track={track} />
    </>
  );
}
