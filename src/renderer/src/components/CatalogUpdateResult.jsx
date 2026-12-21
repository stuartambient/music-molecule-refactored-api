export default function CatalogUpdateResult({ result }) {
  const failed = result.folders?.error || result.files?.error;
  return (
    <div className="catalog-update-result">
      <strong>
        {failed ? 'Update completed with errors' : 'Folders and files update complete'}
      </strong>
      {[
        ['folders', 'Albums'],
        ['files', 'Tracks']
      ].map(([kind, label]) => {
        const phase = result[kind];
        return (
          <div key={kind}>
            <span>
              <strong>{label}:</strong>{' '}
              {phase?.error
                ? 'Scan failed — ' + phase.error
                : phase
                  ? phase.added + ' added · ' + phase.removed + ' removed'
                  : 'Result unavailable'}
            </span>
            {phase?.skippedRoots?.length > 0 && (
              <div>
                Skipped unreadable roots: {phase.skippedRoots.map(({ root }) => root).join(', ')}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
