import HelpButton from './HelpButton';
import { useEffect, useMemo, useRef, useState } from 'react';
import useIpcEvent from '../hooks/useIpcEvent';
import {
  singleTrackFields,
  singleTrackDraft,
  singleTrackChanges,
  singleTrackEditReason
} from '../../../shared/singleTrackFields.js';
import { tagEditingFormat, experimentalTagEditingHelp } from '../../../shared/tagEditing.js';
import { handlePicture } from '../utility/audioUtils';
import { openChildWindow } from './ChildWindows/openChildWindow';
import TagUpdateStatus from './table/TagUpdateStatus';
import RebuildTagsButton from './RebuildTagsButton';
import '../style/TrackMetadataCard.css';

const groups = [...new Set(singleTrackFields.map((field) => field.group))];
const filename = (path = '') => path.split(/[\\/]/).pop();
const clock = (ms) => {
  const seconds = Math.floor(Number(ms || 0) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export default function TrackMetadataCard() {
  const [track, setTrack] = useState(null),
    [draft, setDraft] = useState({});
  const [artwork, setArtwork] = useState(''),
    [image, setImage] = useState('');
  const [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const [updateStatus, setUpdateStatus] = useState(''),
    [tagReport, setTagReport] = useState(null);
  const [queued, setQueued] = useState(null);
  const [artworkNotice, setArtworkNotice] = useState('');
  const [pickingImage, setPickingImage] = useState(false);
  const body = useRef(null);
  const switchDialog = useRef(null),
    pickerFor = useRef(null);
  const busy = saving || updateStatus === 'starting' || pickingImage;
  useEffect(() => {
    // Keep save progress/results below the fixed header in the visible scroll area.
    if (updateStatus && body.current) body.current.scrollTop = 0;
  }, [updateStatus]);
  const reason = track ? singleTrackEditReason(track) : '';
  const original = useMemo(() => (track ? singleTrackDraft(track) : {}), [track]);
  const dirty =
    !!artwork ||
    singleTrackFields.some(({ key }) => String(draft[key] ?? '') !== String(original[key] ?? ''));
  const apply = (row) => {
    if (row.track_id !== track?.track_id) {
      setUpdateStatus('');
      setTagReport(null);
    }
    setTrack(row);
    setDraft(singleTrackDraft(row));
    setArtwork('');
    setError('');
    setQueued(null);
    setArtworkNotice('');
  };
  const receive = (data) => {
    if (data?.listType !== 'single-track' || !data.results?.track_id) return;
    if (busy || pickerFor.current || dirty) {
      if (data.results.track_id !== track?.track_id) setQueued(data.results);
      return;
    }
    apply(data.results);
  };
  const result = (message) => {
    if (!message?.status || message.status === 'starting') return;
    setSaving(false);
    const row = message.res?.files?.find((row) => row.track_id === track?.track_id);
    if (!message.passed?.some((file) => file.track_id === track?.track_id)) {
      // A confirmed read failure updates the catalog error, while this form's
      // unsaved fields and staged artwork stay available for recovery.
      if (row?.error) setTrack(row);
      return;
    }
    if (row) {
      const repairing =
        ['repair', 'read-recovery', 'restore'].includes(message.operation) ||
        message.outcomes?.some(
          (file) =>
            file.track_id === track.track_id &&
            ['repair', 'read-recovery', 'restore'].includes(file.operation) &&
            file.success
        );
      if (repairing) {
        const latest = singleTrackDraft(row);
        setDraft((current) =>
          Object.fromEntries(
            singleTrackFields.map(({ key }) => [
              key,
              String(current[key] ?? '') !== String(original[key] ?? '')
                ? current[key]
                : latest[key]
            ])
          )
        );
      } else {
        if (artwork === '-' && !row.pictures)
          setArtworkNotice(
            'Embedded image removed. The player may still show artwork from the album folder.'
          );
        else if (row.pictures) setArtworkNotice('');
        setDraft(singleTrackDraft(row));
        setArtwork('');
      }
      setTrack(row);
      setError('');
    }
  };
  useIpcEvent('send-to-child', receive, 'tagEditApi');
  useIpcEvent('updated-tags', result, 'tagEditApi');
  useIpcEvent(
    'save-image-folder',
    (path) => {
      if (!saving && updateStatus !== 'starting' && pickerFor.current === track?.track_id)
        setArtwork(path);
    },
    'tagEditApi'
  );
  useIpcEvent(
    'for-submit-form',
    (value) => {
      const paths = Array.isArray(value.filePath) ? value.filePath : [value.filePath];
      if (!busy && paths.includes(track?.audiotrack)) setArtwork(value.tempFile);
    },
    'tagEditApi'
  );
  useEffect(() => {
    window.tagEditApi.childReady();
  }, []);
  useEffect(() => {
    const warn = (event) => {
      if (dirty || busy) {
        event.preventDefault();
        event.returnValue = false;
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);
  useEffect(() => {
    if (queued) switchDialog.current?.showModal();
  }, [queued]);
  useEffect(() => {
    let current = true;
    setImage('');
    if (!track || artwork === '-') return;
    window.tagEditApi
      .getTagArtwork(track.track_id, ...(artwork ? [artwork] : []))
      .then((bytes) => {
        if (current) setImage(bytes ? handlePicture(bytes) : '');
      })
      .catch((failure) => {
        if (current) setError(`Artwork unavailable: ${failure.message}`);
      });
    return () => {
      current = false;
    };
  }, [track, artwork]);
  const choose = async () => {
    if (!track || busy || reason || pickerFor.current) return;
    pickerFor.current = track.track_id;
    setPickingImage(true);
    setError('');
    try {
      await window.tagEditApi.selectImageFromFolder(track.audiotrack, true);
    } catch (failure) {
      setError(failure.message);
    } finally {
      pickerFor.current = null;
      setPickingImage(false);
    }
  };
  const search = async () => {
    setError('');
    try {
      await openChildWindow('cover-search-alt-tags', 'cover-search-alt-tags', {
        artist: String(draft.albumArtists || draft.performers || ''),
        title: String(draft.album || ''),
        path: track.audiotrack,
        type: 'form-search-online'
      });
    } catch (failure) {
      setError(failure.message);
    }
  };
  const save = async (event) => {
    event.preventDefault();
    if (!track || busy || reason) return;
    try {
      const updates = singleTrackChanges(track, draft, artwork);
      if (!Object.keys(updates).length) return;
      setSaving(true);
      setError('');
      const message = await window.tagEditApi.updateTags([
        { id: track.audiotrack, track_id: track.track_id, updates }
      ]);
      result(message);
    } catch (failure) {
      setError(failure.message);
      setUpdateStatus('');
    } finally {
      setSaving(false);
    }
  };
  return (
    <form
      className="track-card"
      onSubmit={save}
      onContextMenu={(event) => {
        if (
          !event.target.matches(
            'input:not([type="checkbox"]):not(:disabled), textarea:not(:disabled)'
          )
        )
          return;
        event.preventDefault();
        window.tagEditApi.showContextMenu({}, 'tag-context-menu');
      }}
    >
      <header className="track-card-header">
        <HelpButton topic="single-track" />
        <span className="track-card-kicker">Edit track metadata</span>
        <h1>{track?.title || filename(track?.audiotrack) || 'Opening track…'}</h1>
        <p>{track?.performers || 'Single-track editor'}</p>
        <small title={track?.audiotrack}>{track?.audiotrack || 'Loading catalog entry…'}</small>
      </header>
      <div className="track-card-body" ref={body}>
        <TagUpdateStatus
          key={track?.track_id ?? 'no-track'}
          backupTrackId={track?.track_id ?? null}
          updateStatus={updateStatus}
          setUpdateStatus={setUpdateStatus}
          setTagReport={setTagReport}
        />
        {track && tagEditingFormat(track.audiotrack).experimental && (
          <p className="track-card-notice" role="note" title={experimentalTagEditingHelp}>
            Experimental tag editing · {tagEditingFormat(track.audiotrack).label}. Some fields may
            not be supported. Test on copies first.
          </p>
        )}
        {reason && (
          <p className="track-card-notice" role="status">
            {reason}
          </p>
        )}
        {track &&
          (track.error || tagReport?.failed?.some((file) => file.track_id === track.track_id)) && (
            <p className="track-card-notice">
              <RebuildTagsButton track={track} disabled={busy} hideRestore />
            </p>
          )}
        {error && (
          <p className="track-card-notice" role="alert">
            {error}
          </p>
        )}
        {track && (
          <>
            <section className="track-card-artwork" aria-label="Artwork">
              <div className="track-card-image">
                {image ? (
                  <img src={image} alt="Embedded track artwork" />
                ) : (
                  <span>
                    {artwork === '-' ? 'Embedded artwork will be removed' : 'No embedded artwork'}
                  </span>
                )}
              </div>
              <div>
                <h2>Embedded artwork</h2>
                <p>
                  {artwork === '-'
                    ? 'Save to remove the embedded image. The player may still show artwork from the album folder.'
                    : !track.pictures && !artwork
                      ? artworkNotice ||
                        'No embedded image is stored in this track. The player may still show artwork from the album folder.'
                      : 'This image is stored in the track. Changes are applied when you save.'}
                </p>
                <div className="track-card-image-actions">
                  <button type="button" disabled={busy || !!reason} onClick={choose}>
                    Choose image…
                  </button>
                  <button type="button" disabled={busy || !!reason} onClick={search}>
                    Search online…
                  </button>
                  <button
                    type="button"
                    disabled={busy || !!reason || (!track.pictures && !artwork)}
                    onClick={() => setArtwork('-')}
                  >
                    Remove embedded image
                  </button>
                  {artwork && (
                    <button type="button" disabled={busy} onClick={() => setArtwork('')}>
                      Undo image change
                    </button>
                  )}
                </div>
              </div>
            </section>
            {groups.map((group) => (
              <fieldset className="track-card-fields" key={group} disabled={busy || !!reason}>
                <legend>{group}</legend>
                {singleTrackFields
                  .filter((field) => field.group === group)
                  .map(({ key, label, type }) => {
                    const unsupported =
                      key === 'performersRole' && /\.mp3$/i.test(track.audiotrack);
                    const props = {
                      id: 'track-card-' + key,
                      name: key,
                      disabled: unsupported,
                      'aria-describedby': unsupported ? 'track-card-role-note' : undefined
                    };
                    return (
                      <label
                        className={
                          type === 'multiline'
                            ? 'wide'
                            : type === 'checkbox'
                              ? 'track-card-check'
                              : ''
                        }
                        key={key}
                        htmlFor={props.id}
                      >
                        <span>{label}</span>
                        {type === 'checkbox' ? (
                          <input
                            {...props}
                            type="checkbox"
                            checked={!!draft[key]}
                            onChange={(event) =>
                              setDraft({ ...draft, [key]: event.target.checked ? 1 : 0 })
                            }
                          />
                        ) : type === 'multiline' ? (
                          <textarea
                            {...props}
                            rows={key === 'lyrics' ? 6 : 3}
                            value={draft[key] ?? ''}
                            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                          />
                        ) : (
                          <input
                            {...props}
                            type={type === 'number' || type === 'integer' ? 'number' : 'text'}
                            step={type === 'integer' ? 1 : 'any'}
                            min={type === 'integer' ? 0 : undefined}
                            value={draft[key] ?? ''}
                            onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                          />
                        )}
                        {unsupported && (
                          <small id="track-card-role-note">
                            Performer roles are unavailable for MP3.
                          </small>
                        )}
                      </label>
                    );
                  })}
              </fieldset>
            ))}
            <details className="track-card-file">
              <summary>File information</summary>
              <dl>
                {[
                  ['Format', track.codecs],
                  ['Duration', clock(track.duration)],
                  ['Sample rate', track.audioSampleRate ? track.audioSampleRate + ' Hz' : ''],
                  ['Bitrate', track.audioBitrate ? track.audioBitrate + ' kbps' : '']
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value || 'Not available'}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        )}
      </div>
      <footer className="track-card-footer">
        <span role="status">
          {pickingImage
            ? 'Choosing image…'
            : busy
              ? 'Saving and checking…'
              : dirty
                ? 'Unsaved changes'
                : 'No unsaved changes'}
        </span>
        <button type="button" onClick={() => window.close()}>
          {dirty ? 'Cancel' : 'Close'}
        </button>
        <button
          className="track-card-save"
          type="submit"
          disabled={!track || !!reason || busy || !dirty}
        >
          Save changes
        </button>
      </footer>
      {queued && (
        <dialog
          ref={switchDialog}
          className="track-card-switch"
          onCancel={(event) => {
            event.preventDefault();
            setQueued(null);
          }}
          aria-labelledby="track-card-switch-title"
        >
          <h2 id="track-card-switch-title">Open another track?</h2>
          <p>
            {pickingImage
              ? 'Finish choosing an image before changing tracks.'
              : busy
                ? 'Wait for the current save to finish before changing tracks.'
                : 'Discard your unsaved form changes and open the selected track?'}
          </p>
          <button type="button" onClick={() => setQueued(null)}>
            Keep editing
          </button>
          <button type="button" disabled={busy} onClick={() => apply(queued)}>
            Discard changes and open
          </button>
        </dialog>
      )}
    </form>
  );
}
