import { useState } from 'react';
import '../style/RebuildTags.css';
import { useTagRepairBackups } from '../utility/tagRepairBackups';

export default function RebuildTagsButton({
  track,
  disabled = false,
  restoreOnly = false,
  hideRestore = false
}) {
  const backups = useTagRepairBackups();
  const backup = backups.find((file) => file.track_id === track?.track_id);
  const restoring = !!backup && (restoreOnly || !track?.error);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  if (!track?.track_id || track.temporary || !/\.mp3$/i.test(track.audiotrack || '')) return null;
  if ((restoreOnly && !restoring) || (hideRestore && restoring)) return null;
  const recover = async (event, operation) => {
    event.stopPropagation();
    if (pending || disabled) return;
    setPending(operation);
    setError('');
    try {
      const result =
        operation === 'restore'
          ? await window.tagEditApi.restoreTrackBackup(track.track_id)
          : operation === 'repair'
            ? await window.tagEditApi.repairTrackTags(track.track_id)
            : await window.tagEditApi.rebuildTrackTags(track.track_id);
      if (!result.cancelled && result.status !== 'success')
        setError(
          result.error ||
            result.failed?.[0]?.error ||
            'Tag recovery could not be confirmed. Open the save result for details.'
        );
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending('');
    }
  };
  return (
    <span className="tag-rebuild-control">
      {restoring ? (
        <button
          type="button"
          className="tag-rebuild-button tag-rebuild-button--repair"
          disabled={disabled || !!pending}
          aria-busy={pending === 'restore'}
          title="Restore the original repair backup. Saved changes since repair will be replaced; a safety copy is retained."
          onClick={(event) => recover(event, 'restore')}
        >
          {pending === 'restore' ? 'Restoring…' : 'Restore original…'}
        </button>
      ) : (
        <>
          <button
            type="button"
            className="tag-rebuild-button tag-rebuild-button--repair"
            disabled={disabled || !!pending}
            aria-busy={pending === 'repair'}
            onClick={(event) => recover(event, 'repair')}
            title={
              error ||
              'Repair leading padding/data with a full backup and verified preservation of tags, artwork and audio. If structural checks fail, try read-only catalog recovery.'
            }
          >
            {pending === 'repair' ? 'Repairing…' : 'Repair tags…'}
          </button>
          <button
            type="button"
            className="tag-rebuild-button tag-rebuild-button--last-resort"
            disabled={disabled || !!pending}
            aria-busy={pending === 'rebuild'}
            onClick={(event) => recover(event, 'rebuild')}
            title={
              error ||
              'Last resort: remove ALL metadata and artwork and create blank tags. Try Repair tags first. Confirmation and backup required.'
            }
          >
            {pending === 'rebuild' ? 'Rebuilding…' : 'Rebuild tags…'}
          </button>
        </>
      )}
      {error && (
        <span className="tag-rebuild-error" role="alert" title={error}>
          {error}
        </span>
      )}
    </span>
  );
}
