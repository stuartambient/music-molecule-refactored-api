/* global window, document, Event, setTimeout */
import { act, useState, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import MediaMenu from '../src/renderer/src/components/MediaMenu.jsx';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext.js';
import Home from '../src/renderer/src/components/Home.jsx';
import reducer from '../src/renderer/src/audioPlayerReducer.js';
import SearchLoading from '../src/renderer/src/components/SearchLoading.jsx';
import useLibraryPages from '../src/renderer/src/hooks/useLibraryPages.jsx';
import { useTracks } from '../src/renderer/src/hooks/useDb.jsx';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw new Error(message);
};
const host = document.createElement('div');
host.style.cssText = 'max-width:900px;margin:60px auto;color:var(--ui-text);';
document.body.append(host);
const root = createRoot(host);
let submissions = [];
export function Menu({ listType = 'files', theme = 'basic' }) {
  const [field, setField] = useState('metadata');
  return (
    <MainAudioContext.Provider
      value={{ state: { listType, mainTheme: theme }, dispatch: () => {} }}
    >
      <h2>Lists / Tracks</h2>
      <MediaMenu
        tracksSearchField={field}
        onTracksSearchFieldChange={setField}
        handleTextSearch={(event) => {
          event.preventDefault();
          submissions.push({ term: event.currentTarget.elements.textsearch.value, field });
        }}
      />
    </MainAudioContext.Provider>
  );
}
export function CoversFixture() {
  const [state, dispatch] = useReducer(reducer, {
    home: true,
    covers: [],
    coversPageNumber: 0,
    coversSearchTerm: '',
    coversSearchField: 'metadata',
    coversMissingReq: 'not-requested',
    coversDateSort: 'DESC'
  });
  return (
    <MainAudioContext.Provider value={{ state, dispatch }}>
      <h2>Covers</h2>
      <Home />
    </MainAudioContext.Provider>
  );
}
window.genreTests = (async () => {
  const results = [];
  await act(async () => {
    root.render(<Menu />);
  });
  const select = document.querySelector('select[aria-label="Search tracks by"]');
  assert(select && select.value === 'metadata', 'Track search default changed');
  await act(async () => {
    select.value = 'genre';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert(
    document.querySelector('input').getAttribute('placeholder') === 'e.g. prog rock',
    'Genre hint missing'
  );
  await act(async () => {
    document.querySelector('input').value = 'rock prog';
    document.querySelector('button[type="submit"]').click();
  });
  assert(
    submissions[0].field === 'genre' && submissions[0].term === 'rock prog',
    'Genre query was not submitted'
  );
  results.push('PASS explicit genre selection and query submission');
  await act(async () => {
    root.render(<Menu listType="albums" />);
  });
  assert(!document.querySelector('select'), 'Genre selector leaked into Albums');
  results.push('PASS Albums search remains separate');
  await act(async () => {
    root.render(null);
  });
  const requests = [],
    actions = [];
  window.ipcApi = {
    getTracks: (...args) =>
      new Promise((resolve) => {
        requests.push({ args, resolve });
      })
  };
  const dispatch = (action) => actions.push(action);
  function Query({ field }) {
    useTracks(0, 'rock', 'DESC', 'same', {}, dispatch, false, field);
    return null;
  }
  await act(async () => {
    root.render(<Query field="metadata" />);
  });
  await act(async () => {
    root.render(<Query field="genre" />);
  });
  assert(
    requests.length === 2 && requests[1].args[3] === 'genre' && requests[1].args[0] === null,
    'Genre mode reused an old cursor/session'
  );
  await act(async () => {
    requests[0].resolve({ items: [{ track_id: 'old' }], nextCursor: null });
  });
  assert(actions.length === 0, 'Old search mode response replaced genre results');
  await act(async () => {
    requests[1].resolve({ items: [{ track_id: 'genre' }], nextCursor: null });
  });
  assert(actions.length === 1 && actions[0].tracks[0].track_id === 'genre', 'Genre result missing');
  results.push('PASS genre mode rejects obsolete responses and resets cursor');
  await act(async () => {
    root.render(null);
  });
  const coverRequests = [];
  window.ipcApi = {
    on: () => () => {},
    getCovers: async (...args) => {
      coverRequests.push(args);
      return { items: [], nextCursor: null };
    }
  };
  await act(async () => {
    root.render(<CoversFixture />);
  });
  const coverSelect = document.querySelector('select[aria-label="Search covers by"]');
  assert(coverSelect.value === 'metadata', 'Covers did not default to folder search');
  await act(async () => {
    coverSelect.value = 'genre';
    coverSelect.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    document.querySelector('input[type="search"]').value = 'rock prog';
    document.querySelector('button[type="submit"]').click();
  });
  assert(
    coverRequests.at(-1)[1] === 'rock prog' && coverRequests.at(-1)[4] === 'genre',
    'Covers genre selector did not reach the query'
  );
  await act(async () => {
    document.getElementById('missing-covers').click();
  });
  assert(
    coverRequests.at(-1)[3] === 'missing-covers' && coverRequests.at(-1)[4] === 'genre',
    'Missing covers lost genre mode'
  );
  await act(async () => {
    document.getElementById('refresh-covers').click();
  });
  assert(
    coverSelect.value === 'metadata' &&
      coverRequests.at(-1)[4] === 'metadata' &&
      coverRequests.at(-1)[1] === '',
    'Refresh did not reset folder mode'
  );
  results.push('PASS Covers Folder/Genre submission, missing filter and refresh reset');
  let finishCoverSearch;
  window.ipcApi = {
    on: () => () => {},
    getCovers: () =>
      new Promise((resolve) => {
        finishCoverSearch = resolve;
      })
  };
  host.style.cssText =
    'display:grid;grid-template-rows:40px 90px minmax(0,1fr);width:900px;height:600px';
  await act(async () => {
    root.render(null);
  });
  await act(async () => {
    root.render(<CoversFixture />);
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 230));
  });
  const coverArea = host.querySelector('.albums-coverview');
  const loaderArea = coverArea.querySelector('[role="status"]');
  assert(loaderArea, 'Actual Covers view did not show pending loader');
  const areaBounds = coverArea.getBoundingClientRect();
  const loaderBounds = loaderArea.getBoundingClientRect();
  assert(
    areaBounds.height > 200 && Math.abs(areaBounds.height - loaderBounds.height) < 2,
    'Covers loader did not fill results area'
  );
  assert(Math.abs(areaBounds.top - loaderBounds.top) < 2, 'Covers loader covered search controls');
  await act(async () => {
    finishCoverSearch({ items: [], nextCursor: null });
  });
  assert(
    !coverArea.querySelector('[role="status"]') && coverArea.textContent.includes('No results'),
    'Actual Covers empty result did not clear loader'
  );
  results.push('PASS actual Covers loader fills results area and clears on empty completion');
  host.style.cssText = 'max-width:900px;margin:60px auto;color:var(--ui-text);';
  // Exercise delayed initial-page feedback against the actual shared query hook.
  for (const kind of ['tracks', 'albums', 'covers']) {
    const pending = [];
    const send = () => {};
    window.ipcApi = Object.fromEntries(
      ['getTracks', 'getAlbums', 'getCovers'].map((method) => [
        method,
        () => new Promise((resolve, reject) => pending.push({ resolve, reject }))
      ])
    );
    function LoadingQuery({ term, page = 0 }) {
      const query = useLibraryPages(kind, page, term, 'DESC', '', send);
      return (
        <div aria-busy={query.loading}>
          <SearchLoading loading={query.initialLoading} requestKey={query.requestKey} />
          {!query.loading && <span>{query.error || 'Complete'}</span>}
        </div>
      );
    }
    await act(async () => {
      root.render(<LoadingQuery term="slow" />);
    });
    assert(!host.querySelector('[role="status"]'), `${kind}: loader flashed immediately`);
    assert(host.querySelector('[aria-busy="true"]'), `${kind}: missing pending state`);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230));
    });
    assert(host.querySelector('[role="status"]'), `${kind}: slow query missing loader`);
    await act(async () => {
      root.render(<LoadingQuery term="newer" />);
    });
    assert(!host.querySelector('[role="status"]'), `${kind}: newer query inherited old timer`);
    await act(async () => {
      pending[0].resolve({ items: [], nextCursor: null });
    });
    assert(host.querySelector('[aria-busy="true"]'), `${kind}: stale response cleared pending`);
    await act(async () => {
      pending[1].resolve({ items: [], nextCursor: { id: 'next' } });
    });
    assert(
      !host.querySelector('[role="status"]') && host.textContent === 'Complete',
      `${kind}: fast query did not finish cleanly`
    );
    await act(async () => {
      root.render(<LoadingQuery term="newer" page={1} />);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230));
    });
    assert(
      !host.querySelector('[role="status"]') && host.querySelector('[aria-busy="true"]'),
      `${kind}: later page blocked results`
    );
    await act(async () => {
      pending[2].resolve({ items: [], nextCursor: null });
    });
    await act(async () => {
      root.render(<LoadingQuery term="failure" />);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 230));
    });
    assert(host.querySelector('[role="status"]'), `${kind}: pending failure missing loader`);
    await act(async () => {
      pending[3].reject(new Error('Query failed'));
    });
    assert(
      !host.querySelector('[role="status"]') && host.textContent === 'Query failed',
      `${kind}: error left loader active`
    );
    await act(async () => {
      root.render(null);
    });
    results.push(
      `PASS ${kind} delayed search loader, replacement queries, errors and later-page feedback`
    );
  }
  window.ipcApi = { on: () => () => {}, getCovers: async () => ({ items: [], nextCursor: null }) };

  await act(async () => {
    root.render(<Menu />);
  });
  const preview = document.querySelector('select');
  await act(async () => {
    preview.value = 'genre';
    preview.dispatchEvent(new Event('change', { bubbles: true }));
  });
  window.showGenreTheme = async (theme) => {
    document.documentElement.className = theme;
    await act(async () => {
      root.render(
        <>
          <Menu theme={theme} />
          <CoversFixture />
        </>
      );
    });
  };
  window.checkCoversEqualizer = async (theme) => {
    document.documentElement.className = theme;
    host.style.cssText = 'width:100%;margin:0;color:var(--ui-text)';
    const listeners = new Set();
    let opens = 0;
    const snapshot = { settings: { enabled: false }, engine: 'mpv', available: true, error: '' };
    window.ipcApi = {
      on: (channel, callback) => {
        if (channel === 'equalizer-state') listeners.add(callback);
        return () => listeners.delete(callback);
      },
      getCovers: async () => ({ items: [], nextCursor: null }),
      getEqualizer: async () => snapshot,
      openEqualizer: async () => {
        opens++;
      }
    };
    await act(async () => {
      root.render(null);
    });
    await act(async () => {
      root.render(<CoversFixture />);
    });
    const toolbar = host.querySelector('.album-cover-tools');
    const eq = toolbar.querySelector('.covers-equalizer button');
    const search = toolbar.querySelector('.covers-search-container').getBoundingClientRect();
    const gapless = toolbar.querySelector('.covers-gapless').getBoundingClientRect();
    const box = eq.getBoundingClientRect();
    assert(eq.title === 'Equalizer — Off', 'Covers EQ does not show its initial state');
    assert(
      search.right <= box.left && box.right <= gapless.left,
      'Covers EQ overlaps search or Gapless'
    );
    const center = (rect) => rect.top + rect.height / 2;
    assert(Math.abs(center(box) - center(gapless)) < 2, 'Covers EQ is not vertically centered');
    const bounds = toolbar.getBoundingClientRect();
    for (const item of toolbar.children) {
      const rect = item.getBoundingClientRect();
      assert(
        rect.left >= bounds.left && rect.right <= bounds.right + 1,
        'Covers toolbar overflows'
      );
    }
    await act(async () => {
      eq.click();
    });
    assert(opens === 1, 'Covers shortcut did not open the shared equalizer');
    await act(async () => {
      listeners.forEach((callback) => callback({ ...snapshot, settings: { enabled: true } }));
    });
    assert(
      eq.title === 'Equalizer — On' && eq.classList.contains('is-enabled'),
      'Covers EQ did not update its active indicator'
    );
    await act(async () => {
      listeners.forEach((callback) => callback(snapshot));
    });
    assert(!eq.classList.contains('is-enabled'), 'Covers EQ did not clear its active indicator');
    return true;
  };
  return results;
})();
