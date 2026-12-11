/* global window, document, Event, HTMLInputElement, atob, setTimeout */
import { act } from 'react';
import '../src/renderer/src/appstyles/mainThemes.css';
import { testMpvMetadataRefresh } from './mpvMetadataCases.jsx';
import { createRoot } from 'react-dom/client';
import TrackMetadataCard from '../src/renderer/src/components/TrackMetadataCard.jsx';
import { singleTrackFields } from '../src/shared/singleTrackFields.js';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
const listeners = new Map(),
  saves = [],
  searches = [],
  editMenus = [];
const image = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8X8AAAAASUVORK5CYII='
  ),
  (c) => c.charCodeAt(0)
);
const track = {
  track_id: 'one',
  audiotrack: 'C:/Fixture/Evening Ensemble/01 - Quiet Morning.flac',
  title: 'Quiet Morning',
  performers: 'Evening Ensemble',
  album: 'After Hours',
  genres: 'Ambient',
  track: 1,
  trackCount: 8,
  disc: 1,
  discCount: 1,
  year: 2026,
  pictures: 1,
  duration: 245000,
  codecs: 'FLAC Audio',
  audioSampleRate: 44100,
  audioBitrate: 820
};
let current = { ...track },
  fail = false;
const emit = (event, value) => {
  for (const handler of listeners.get(event) || []) handler(value);
};
window.tagEditApi = {
  on: (event, handler) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(handler);
    return () => listeners.get(event).delete(handler);
  },
  showContextMenu: (...args) => editMenus.push(args),
  childReady: () => emit('send-to-child', { listType: 'single-track', results: current }),
  getPendingTagSaves: async () => [],
  getTagArtwork: async (_id, staged) => (staged || current.pictures ? image : 0),
  selectImageFromFolder: async () => emit('save-image-folder', 'C:/Fixture/front.png'),
  showChild: async (request) => searches.push(request),
  updateTags: async (edits) => {
    saves.push(edits);
    emit('updated-tags', {
      status: 'starting',
      affected: edits.map((edit) => ({ track_id: edit.track_id, id: edit.id }))
    });
    let result;
    if (fail)
      result = {
        status: 'failed',
        passed: [],
        failed: [{ track_id: 'one', id: track.audiotrack, error: 'Simulated file lock' }],
        res: { files: [] },
        pending: []
      };
    else {
      current = { ...current, ...edits[0].updates };
      if (edits[0].updates['picture-location'])
        current.pictures = edits[0].updates['picture-location'] === '-' ? 0 : 1;
      delete current['picture-location'];
      result = {
        status: 'success',
        passed: [{ track_id: current.track_id, track: current.audiotrack }],
        failed: [],
        res: { files: [current] },
        pending: []
      };
    }
    emit('updated-tags', result);
    return result;
  }
};
const host = document.createElement('div');
document.body.append(host);
const root = createRoot(host);
const button = (text) =>
  [...document.querySelectorAll('button')].find((node) => node.textContent === text);
const click = async (node) => {
  assert(node, 'Missing button');
  await act(async () => node.click());
};
const change = async (key, value) =>
  act(async () => {
    const input = document.getElementById('track-card-' + key);
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
window.trackCardTests = (async () => {
  await act(async () => root.render(<TrackMetadataCard />));
  assert(
    document.getElementById('track-card-title').value === 'Quiet Morning',
    'Catalog values missing'
  );
  assert(
    singleTrackFields.every((field) => document.getElementById('track-card-' + field.key)),
    'Missing supported fields'
  );
  for (const key of ['title', 'performers', 'comment', 'trackCount']) {
    const field = document.getElementById('track-card-' + key);
    const menuEvent = new Event('contextmenu', { bubbles: true, cancelable: true });
    field.dispatchEvent(menuEvent);
    assert(
      menuEvent.defaultPrevented && editMenus.at(-1)?.[1] === 'tag-context-menu',
      'Missing native editing menu for ' + key
    );
  }
  const menusBefore = editMenus.length;
  document
    .querySelector('.track-card-header')
    .dispatchEvent(new Event('contextmenu', { bubbles: true }));
  document
    .getElementById('track-card-isCompilation')
    .dispatchEvent(new Event('contextmenu', { bubbles: true }));
  assert(editMenus.length === menusBefore, 'Text editing menu opened outside text fields');
  assert(button('Save changes').disabled, 'Unchanged form can save');
  await change('title', 'Updated title');
  const scrollBody = document.querySelector('.track-card-body');
  scrollBody.scrollTop = scrollBody.scrollHeight;
  assert(scrollBody.scrollTop > 0, 'Save visibility check must start scrolled down');
  await click(button('Save changes'));
  assert(scrollBody.scrollTop === 0, 'Save result remained above the visible scroll area');
  const resultBounds = document.querySelector('.tag-save-panel').getBoundingClientRect();
  const bodyBounds = scrollBody.getBoundingClientRect();
  const headerBounds = document.querySelector('.track-card-header').getBoundingClientRect();
  assert(
    resultBounds.top >= headerBounds.bottom && resultBounds.bottom <= bodyBounds.bottom,
    'Save result is obscured by the header or outside the visible body'
  );
  assert(Object.keys(saves[0][0].updates).join(',') === 'title', 'Unchanged fields were submitted');
  assert(
    document.getElementById('track-card-title').value === 'Updated title' &&
      button('Save changes').disabled,
    'Confirmed save did not reset baseline'
  );
  const originalPicker = window.tagEditApi.selectImageFromFolder;
  let resolvePicker,
    pickerCalls = 0;
  window.tagEditApi.selectImageFromFolder = () => {
    pickerCalls++;
    return new Promise((resolve) => {
      resolvePicker = resolve;
    });
  };
  await act(async () => {
    button('Choose image…').click();
    button('Choose image…').click();
  });
  assert(
    pickerCalls === 1 && button('Choose image…').disabled && button('Save changes').disabled,
    'Repeated activation opened overlapping image pickers'
  );
  await act(async () => resolvePicker());
  assert(
    !button('Choose image…').disabled && button('Save changes').disabled,
    'Cancelled picker did not release controls or dirtied artwork'
  );
  await act(async () => {
    button('Choose image…').click();
    button('Choose image…').click();
  });
  assert(pickerCalls === 2, 'Picker did not reopen after cancel or opened twice');
  await act(async () => {
    emit('save-image-folder', 'C:/Fixture/front.png');
    resolvePicker();
  });
  window.tagEditApi.selectImageFromFolder = originalPicker;
  await click(button('Save changes'));
  assert(
    saves.at(-1)[0].updates['picture-location'] === 'C:/Fixture/front.png',
    'Artwork did not use picker/save workflow'
  );
  await click(button('Remove embedded image'));
  assert(
    !document.body.textContent.includes('Embedded image removed.'),
    'Removal announced before saving'
  );
  fail = true;
  await click(button('Save changes'));
  assert(
    !document.body.textContent.includes('Embedded image removed.'),
    'Failed removal announced as confirmed'
  );
  fail = false;
  await click(button('Save changes'));
  assert(
    document.body.textContent.includes(
      'Embedded image removed. The player may still show artwork from the album folder.'
    ),
    'Confirmed removal explanation missing'
  );
  assert(
    saves.at(-1)[0].updates['picture-location'] === '-',
    'Embedded artwork removal not submitted'
  );
  assert(
    document.body.textContent.includes('No embedded artwork') &&
      document.body.textContent.includes('album folder') &&
      button('Remove embedded image').disabled,
    'Removed artwork still appears embedded or folder fallback is unexplained'
  );
  await act(async () => root.render(null));
  await act(async () => root.render(<TrackMetadataCard />));
  assert(
    document.body.textContent.includes('No embedded artwork') &&
      button('Remove embedded image').disabled,
    'Reopening removed artwork is misleading'
  );
  await click(button('Search online…'));
  assert(
    searches[0].name === 'cover-search-alt-tags' &&
      searches[0].data.results.type === 'form-search-online',
    'Artwork search not staged'
  );
  fail = true;
  await change('title', 'Retain after failure');
  await click(button('Save changes'));
  assert(
    document.getElementById('track-card-title').value === 'Retain after failure' &&
      !button('Save changes').disabled,
    'Save failure discarded edits'
  );
  const saveOperation = window.tagEditApi.updateTags;
  window.tagEditApi.updateTags = async () => {
    emit('updated-tags', { status: 'starting' });
    throw new Error('Save transport interrupted');
  };
  await click(button('Save changes'));
  assert(
    !button('Save changes').disabled &&
      document.getElementById('track-card-title').value === 'Retain after failure',
    'Interrupted save left the form locked or erased edits'
  );
  window.tagEditApi.updateTags = saveOperation;
  const closing = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(closing);
  assert(closing.defaultPrevented, 'Dirty close not guarded');
  const other = { ...track, track_id: 'two', title: 'Another track' };
  await act(async () => emit('send-to-child', { listType: 'single-track', results: other }));
  assert(
    document.querySelector('dialog.track-card-switch').open,
    'New selection discarded dirty form'
  );
  await click(button('Keep editing'));
  assert(
    document.getElementById('track-card-title').value === 'Retain after failure',
    'Keep editing lost draft'
  );
  await act(async () => emit('send-to-child', { listType: 'single-track', results: other }));
  await click(button('Discard changes and open'));
  assert(
    document.getElementById('track-card-title').value === 'Another track',
    'Discard did not open requested track'
  );
  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: { ...other, track_id: 'wav', audiotrack: 'C:/Fixture/pcm.wav' }
    })
  );
  assert(
    document.body.textContent.includes('MP3 and FLAC') &&
      document.getElementById('track-card-title').matches(':disabled'),
    'Unsupported format is editable'
  );
  for (const extension of ['m4a', 'ogg', 'opus', 'ape']) {
    await act(async () =>
      emit('send-to-child', {
        listType: 'single-track',
        results: {
          ...other,
          track_id: extension,
          audiotrack: `C:/Fixture/test.${extension}`
        }
      })
    );
    assert(
      document.body.textContent.includes('Experimental tag editing') &&
        !document.getElementById('track-card-title').matches(':disabled'),
      `Experimental ${extension} is not clearly labelled and editable`
    );
  }
  await act(async () =>
    emit('send-to-child', { listType: 'single-track', results: { ...track, error: 'Read failed' } })
  );
  assert(
    document.body.textContent.includes('Recheck') && button('Save changes').disabled,
    'Track Error did not lock form'
  );
  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: { ...track, audiotrack: 'C:/Fixture/bad.mp3', error: 'MPEG audio header not found' }
    })
  );
  assert(button('Rebuild tags…'), 'MP3 Track Error does not offer tag rebuilding');
  let rebuildRequests = 0;
  window.tagEditApi.rebuildTrackTags = async () => {
    rebuildRequests++;
    return { cancelled: true };
  };
  await click(button('Rebuild tags…'));
  assert(
    rebuildRequests === 1 &&
      button('Save changes').disabled &&
      document.getElementById('track-card-title').value === track.title,
    'Cancelled tag rebuild changed the form or bypassed the Track Error'
  );
  let repairRequests = 0;
  window.tagEditApi.repairTrackTags = async () => {
    repairRequests++;
    return { cancelled: true };
  };
  await click(button('Repair tags…'));
  assert(
    repairRequests === 1 && button('Save changes').disabled,
    'Cancelled repair changed the card'
  );
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      operation: 'read-recovery',
      passed: [{ track_id: track.track_id }],
      failed: [],
      pending: [],
      outcomes: [
        {
          track_id: track.track_id,
          success: true,
          operation: 'read-recovery',
          outcome: 'Metadata/audio information recovered; file unchanged'
        }
      ],
      res: {
        files: [
          {
            ...track,
            audiotrack: 'C:/Fixture/bad.mp3',
            title: 'Recovered title',
            error: 'Audio information recovered; file unchanged. Tag editing remains disabled.'
          }
        ]
      }
    })
  );
  assert(
    document.getElementById('track-card-title').value === 'Recovered title' &&
      document.getElementById('track-card-title').matches(':disabled') &&
      button('Save changes').disabled,
    'Read-only recovery did not refresh the title or unlocked tag editing'
  );
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      operation: 'repair',
      passed: [{ track_id: track.track_id }],
      failed: [],
      pending: [],
      res: { files: [{ ...track, audiotrack: 'C:/Fixture/bad.mp3', error: null }] }
    })
  );
  await change('title', 'My unfinished title');
  await act(async () =>
    emit('updated-tags', {
      status: 'failed',
      passed: [],
      failed: [
        { track_id: track.track_id, id: 'C:/Fixture/bad.mp3', error: 'MPEG audio header not found' }
      ],
      outcomes: [
        {
          track_id: track.track_id,
          id: 'C:/Fixture/bad.mp3',
          success: false,
          catalog: { status: 'error_recorded', error: 'MPEG audio header not found' }
        }
      ],
      pending: [],
      res: {
        files: [
          { ...track, audiotrack: 'C:/Fixture/bad.mp3', error: 'MPEG audio header not found' }
        ]
      }
    })
  );
  assert(
    document.getElementById('track-card-title').value === 'My unfinished title' &&
      document.getElementById('track-card-title').matches(':disabled') &&
      button('Repair tags…'),
    'Failed save did not apply the catalog error immediately or discarded the draft'
  );
  const repairRow = { ...track, audiotrack: 'C:/Fixture/bad.mp3', error: null };
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      operation: 'repair',
      passed: [{ track_id: track.track_id }],
      outcomes: [{ track_id: track.track_id, success: true, operation: 'repair' }],
      res: { files: [repairRow] },
      failed: []
    })
  );
  assert(
    document.getElementById('track-card-title').value === 'My unfinished title' &&
      !document.getElementById('track-card-title').matches(':disabled'),
    'Successful repair discarded the failed-save draft or kept the form locked'
  );
  await change('title', track.title);
  current = { ...repairRow };
  fail = true;
  await change('title', 'Keep this unsaved draft');
  await click(button('Save changes'));
  window.tagEditApi.repairTrackTags = async () => {
    const message = {
      status: 'success',
      operation: 'repair',
      passed: [{ track_id: track.track_id }],
      outcomes: [{ track_id: track.track_id, success: true, operation: 'repair' }],
      res: { files: [repairRow] },
      failed: []
    };
    emit('updated-tags', message);
    return message;
  };
  await click(button('Repair tags…'));
  assert(
    document.getElementById('track-card-title').value === 'Keep this unsaved draft' &&
      !button('Save changes').disabled,
    'Metadata-preserving repair discarded the single-track draft'
  );
  await change('title', repairRow.title);
  fail = false;

  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: {
        ...track,
        track_id: 'long-path',
        audiotrack:
          'C:/Fixture/' + 'A very long album folder name '.repeat(8) + '/01 - A track.flac',
        title: 'Long-path track'
      }
    })
  );
  const cardBounds = document.querySelector('.track-card').getBoundingClientRect();
  const fieldBounds = document.getElementById('track-card-performers').getBoundingClientRect();
  assert(
    fieldBounds.right <= cardBounds.right,
    `Second column extends beyond card with a long path: field=${fieldBounds.right}, card=${cardBounds.right}`
  );
  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: {
        ...track,
        track_id: 'long-fields',
        title: 'An unusually long track title '.repeat(4),
        performers: 'Several performers with long names '.repeat(4),
        album: 'An extended album title '.repeat(10)
      }
    })
  );
  const firstColumn = document.getElementById('track-card-title').getBoundingClientRect();
  const secondColumn = document.getElementById('track-card-performers').getBoundingClientRect();
  assert(
    firstColumn.right < secondColumn.left &&
      secondColumn.right <= document.querySelector('.track-card').getBoundingClientRect().right,
    'Long first-column values crowd or clip the second column'
  );
  const repairedPath = track.audiotrack.replace(/\.flac$/i, '.mp3');
  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: {
        ...track,
        track_id: 'long-fields',
        audiotrack: repairedPath
      }
    })
  );
  window.tagEditApi.getTagRepairBackups = async () => [
    {
      track_id: 'long-fields',
      id: repairedPath,
      backupPath: repairedPath + '.mm-tag-backup-test.bak'
    },
    { track_id: 'another-repaired-track', id: 'L:/Other.mp3', backupPath: 'L:/Other.mp3.bak' }
  ];
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      operation: 'repair',
      passed: [{ track_id: 'long-fields', track: repairedPath }],
      outcomes: [
        {
          track_id: 'long-fields',
          id: repairedPath,
          success: true,
          operation: 'repair',
          backupPath: repairedPath + '.mm-tag-backup-test.bak'
        }
      ],
      failed: [],
      pending: [],
      res: { files: [] }
    })
  );
  await click(button('View result'));
  assert(
    document.querySelector('dialog').textContent.includes('Original backup:'),
    'Repair result fixture did not include its backup record'
  );
  await click(
    [...document.querySelector('dialog').querySelectorAll('button')].find(
      (node) => node.textContent === 'Close'
    )
  );
  assert(
    document
      .querySelector('[aria-label="Repair backups"]')
      ?.textContent.includes('Original repair backups · 1'),
    'Individual form did not scope the backup count to its current track'
  );
  assert(
    !button('Restore original…'),
    'Individual form shows a redundant standalone restore button'
  );
  await click(button('Review backups'));
  assert(
    [...document.querySelector('dialog').querySelectorAll('button')].some(
      (node) => node.textContent === 'Restore original…'
    ),
    'Review backups lost its restore action'
  );
  assert(
    document.querySelector('dialog').textContent.includes(repairedPath.split('/').pop()) &&
      !document.querySelector('dialog').textContent.includes('Other.mp3'),
    'Individual backup review includes another track'
  );
  window.tagEditApi.getPendingTagSaves = async () => [
    {
      track_id: 'long-fields',
      id: repairedPath,
      phase: 'incomplete',
      error: 'Previous repair record',
      backupPath: repairedPath + '.bak'
    }
  ];
  // Switching must also close a backup review opened for the previous track.
  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: {
        ...track,
        track_id: 'unrepaired-next-track'
      }
    })
  );
  assert(
    !document.querySelector('[aria-label="Repair backups"]') &&
      !document.querySelector('dialog') &&
      !button('Review backups'),
    'Backup review from the repaired track carried over to the next track'
  );
  assert(
    !document.querySelector('[aria-label="Latest save"]') && !button('View result'),
    'Previous track latest result and backup record carried over to the next form'
  );
  assert(
    !document.querySelector('.tag-save-attention-toggle'),
    'Previous track unfinished backup record carried into the next form'
  );
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      operation: 'repair',
      passed: [{ track_id: 'long-fields', track: repairedPath }],
      outcomes: [
        {
          track_id: 'long-fields',
          id: repairedPath,
          success: true,
          operation: 'repair',
          backupPath: repairedPath + '.mm-tag-backup-test.bak'
        }
      ],
      failed: [],
      pending: [],
      res: { files: [] }
    })
  );
  assert(
    !document.querySelector('[aria-label="Latest save"]') && !button('View result'),
    'Late repair result for the previous track appeared in the next form'
  );

  await act(async () =>
    emit('send-to-child', {
      listType: 'single-track',
      results: {
        ...track,
        track_id: 'long-fields',
        audiotrack: repairedPath
      }
    })
  );
  assert(
    document.querySelector('[aria-label="Repair backups"]') && button('Review backups'),
    'Returning to the repaired track lost its backup review'
  );
  window.tagEditApi.getPendingTagSaves = async () => [];
  window.tagEditApi.getTagRepairBackups = async () => [];
  await act(async () =>
    emit('updated-tags', {
      status: 'success',
      passed: [],
      failed: [],
      pending: [],
      res: { files: [] }
    })
  );
  current = { ...track };
  fail = false;
  await act(async () => root.render(null));
  assert(
    [...listeners.values()].every((set) => set.size === 0),
    'Card event listeners leaked'
  );
  const liveResult = await testMpvMetadataRefresh();
  await act(async () => root.render(<TrackMetadataCard />));
  window.showTrackCardTheme = async (theme) => {
    document.documentElement.className = theme;
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  return [
    'PASS single-track fields, changed-only saves, artwork staging, failure retention, dirty-close/switch guards and unsupported formats',
    liveResult
  ];
})();
