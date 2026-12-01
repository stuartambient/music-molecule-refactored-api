import { useEffect, useState } from 'react';
import '../style/SearchLoading.css';

// Keep quick searches quiet, and reset the delay when a newer query takes over.
export default function SearchLoading({ loading, requestKey, label = 'Searching…' }) {
  const [visibleFor, setVisibleFor] = useState(null);
  useEffect(() => {
    if (!loading) {
      setVisibleFor(null);
      return;
    }
    const timer = setTimeout(() => setVisibleFor(requestKey), 180);
    return () => clearTimeout(timer);
  }, [loading, requestKey]);
  if (!loading || visibleFor !== requestKey) return null;
  return (
    <div className="search-loading" role="status" aria-live="polite">
      <div className="search-loading-card">
        <span className="search-loading-spinner" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}
