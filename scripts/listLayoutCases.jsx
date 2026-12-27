/* global window, document, getComputedStyle, Event, EventTarget, setTimeout */
/* eslint-disable react-refresh/only-export-components -- Isolated renderer fixture. */
import { act, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Virtuoso } from 'react-virtuoso';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import usePlayback from '../src/renderer/src/hooks/usePlayback';
import { PlaybackAudio } from '../src/renderer/src/utility/playbackAudio';
import Player from '../src/renderer/src/components/Player';
import PlayerScrubber from '../src/renderer/src/components/PlayerScrubber';
import MainNav from '../src/renderer/src/components/MainNav';
import Item from '../src/renderer/src/components/Item';
import AlbumTrackList from '../src/renderer/src/components/AlbumTrackList';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (v, m) => {
  if (!v) throw Error(m);
};
const wait = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
const track = {
  track_id: 'one',
  audiotrack: 'C:/Music/Collection/one.flac',
  performers: 'A performer with a long display name',
  title: 'A title with plenty of detail to check truncation',
  album: 'A collection of sound',
  duration: 271000,
  year: 2024,
  genres: 'Ambient, Electronic, Experimental',
  audioBitrate: 1411,
  audioSampleRate: 96000,
  codecs: 'FLAC Audio',
  albumArtists: 'Ensemble',
  composers: 'Composer',
  track: 1,
  trackCount: 12,
  disc: 1,
  discCount: 2
};
const base = {
  player: true,
  library: true,
  minimalmode: false,
  home: false,
  tagEditor: false,
  update: false,
  listType: 'files',
  mainTheme: 'basic',
  playlistTracks: [],
  tracks: [],
  playbackTrack: null,
  playbackQueue: [],
  playbackRequest: 0,
  listSelections: {},
  pause: true
};
const root = createRoot(document.getElementById('root'));
const listeners = new Map();
let stopped = 0;
window.ipcApi = {
  on: (name, fn) => {
    if (!listeners.has(name)) listeners.set(name, new Set());
    listeners.get(name).add(fn);
    return () => listeners.get(name).delete(fn);
  },
  getCover: async () => null,
  isLiked: async () => ({ like: 0 }),
  checkTrackAvailability: async () => ({ available: true }),
  mpvLoad: async () => ({ ok: true }),
  mpvControl: async () => ({ ok: true }),
  mpvStop: async () => {
    stopped++;
    return { ok: true };
  }
};
class FakeAudio extends EventTarget {
  volume = 0.5;
  currentTime = 0;
  duration = NaN;
  paused = true;
  src = '';
  error = null;
  pause() {
    this.paused = true;
  }
  play() {
    this.paused = false;
    return Promise.resolve();
  }
  load() {
    if (this.src) {
      this.duration = 271;
      this.dispatchEvent(new Event('loadedmetadata'));
    } else {
      this.currentTime = 0;
      this.duration = NaN;
      this.dispatchEvent(new Event('emptied'));
    }
  }
  removeAttribute(name) {
    if (name === 'src') this.src = '';
  }
}
let state, dispatch, audio;
function Preview({ backend, minimalmode }) {
  const [current, send] = useReducer(reducer, null, () =>
    reducer(
      {
        ...base,
        minimalmode,
        minimalmodeInfo: minimalmode,
        volume: 0.5,
        playbackBackend: backend,
        audioRef: { current: audio }
      },
      {
        type: 'select-track',
        track,
        index: 0,
        queue: [track],
        list: 'albumTracksActive',
        albumPath: 'C:/Music/Collection',
        play: true
      }
    )
  );
  state = current;
  dispatch = send;
  usePlayback(current, send);
  const [time, setTime] = useState('00:00');
  return (
    <MainAudioContext.Provider value={{ state: current, dispatch: send }}>
      <Player />
      <span data-time>{time}</span>
      <PlayerScrubber cTime={time} setCTime={setTime} />
    </MainAudioContext.Provider>
  );
}
function Layout({ width, theme, type = 'files' }) {
  const s = { ...base, mainTheme: theme };
  return (
    <MainAudioContext.Provider value={{ state: s, dispatch: () => {} }}>
      <div className="layout-fixture" style={{ width: Math.max(660, width) }}>
        <MainNav onClick={() => {}} />
        <div className="results" style={{ width, gridColumn: '1 / -1', gridRow: 2 }}>
          <Virtuoso
            className={type === 'files' ? 'files-list' : 'playlist-list'}
            style={{ height: 280, width: '100%' }}
            defaultItemHeight={80}
            initialItemCount={3}
            data={[
              track,
              {
                track_id: 'sparse',
                audiotrack: 'C:/Music/two.flac',
                title: 'Short',
                performers: 'A',
                album: 'B'
              },
              {
                ...track,
                track_id: 'long',
                genres: 'A very long genre tag '.repeat(30),
                temporary: type === 'playlist'
              }
            ]}
            itemContent={(index, row) => (
              <Item
                type={type}
                track={row}
                artist={row.performers}
                title={row.title}
                album={row.album}
                divId={row.track_id + '--item-div'}
                id={row.track_id}
                href={row.track_id}
                data-val={index}
                showSelectionPlay={index === 1}
              />
            )}
          />
          <ul className="albumtracks">
            <AlbumTrackList
              tracks={Array.from({ length: 32 }, (_, i) => ({
                ...track,
                track_id: String(i),
                title: 'Expanded album track ' + i
              }))}
              albumPath="C:/Music/Collection"
            />
          </ul>
        </div>
      </div>
    </MainAudioContext.Provider>
  );
}
window.runListLayoutCases = async () => {
  const results = [];
  for (const backend of ['builtin', 'mpv'])
    for (const minimalmode of [false, true]) {
      stopped = 0;
      audio = new PlaybackAudio(new FakeAudio());
      await act(async () =>
        root.render(
          <Preview key={backend + minimalmode} backend={backend} minimalmode={minimalmode} />
        )
      );
      await wait();
      if (minimalmode)
        assert(
          document.querySelector('.mini-track-info .mini-track-title')?.textContent === track.title,
          'Compact information was not visible during playback'
        );
      const request = state.playbackRequest;
      const receive = [...(listeners.get('mpv-state') || [])][0];
      await act(async () => {
        if (backend === 'mpv') {
          // Capture the session id from the controller currently used by the stable audio facade.
          receive({
            sessionId: audio.transport.sessionId,
            trackId: 'one',
            index: 0,
            entryKey: 'entry-one',
            ready: true,
            duration: 271,
            position: 42,
            ended: false
          });
        } else {
          audio.nativeAudio.currentTime = 42;
          audio.nativeAudio.dispatchEvent(new Event('timeupdate'));
        }
      });
      assert(
        document.querySelector('[data-time]').textContent === '00:42',
        backend + ' did not set initial timeline'
      );
      await act(async () => {
        if (backend === 'mpv')
          receive({
            sessionId: audio.transport.sessionId,
            trackId: 'one',
            index: 0,
            entryKey: 'entry-one',
            ready: true,
            duration: 271,
            position: 271,
            type: 'ended',
            ended: true
          });
        else audio.nativeAudio.dispatchEvent(new Event('ended'));
      });
      await wait();
      assert(
        state.playbackTrack === null &&
          state.active === '' &&
          state.title === '' &&
          state.duration === '' &&
          state.playbackQueue.length === 0,
        backend + ' did not clear ended album preview'
      );
      assert(
        document.querySelector('[data-time]').textContent === '00:00' &&
          document.querySelector('.seekbar').style.width === '0%',
        backend + ' did not reset timeline'
      );
      if (minimalmode)
        assert(
          !document.querySelector('.mini-track-info') &&
            !document.querySelector('.mini-track-title'),
          'Idle Compact retains a title or unknown-title fallback after EOF'
        );
      assert(
        state.playbackRequest === request + 1,
        backend + ' did not invalidate finished session'
      );
      if (backend === 'mpv') assert(stopped === 1, 'mpv finished session was not stopped');
      else
        assert(
          audio.nativeAudio.src === '' && audio.nativeAudio.paused,
          'built-in source remained loaded'
        );
      await act(async () => dispatch({ type: 'pauseplay' }));
      assert(
        state.playbackTrack === null && state.pause,
        'Finished preview could be restarted by stale player controls'
      );
      results.push(
        'PASS ' +
          backend +
          (minimalmode ? ' Compact' : ' full player') +
          ' album EOF unloads source, clears metadata and resets timeline'
      );
      await act(async () => root.render(null));
      audio.dispose();
    }
  for (const theme of ['basic', 'theme-1'])
    for (const type of ['files', 'playlist'])
      for (const width of [400, 720, 1100, 1550]) {
        document.documentElement.className = theme;
        await act(async () => root.render(<Layout width={width} theme={theme} type={type} />));
        await wait();
        const visible = (group) =>
          getComputedStyle(document.querySelector('.track-facts--' + group)).display !== 'none';
        assert(visible('primary') === width >= 600, 'Primary breakpoint wrong');
        assert(visible('audio') === width >= 960, 'Audio breakpoint wrong');
        assert(visible('extended') === width >= 1400, 'Extended breakpoint wrong');
        const details = document.querySelector('.track-details');
        assert(
          details.scrollWidth <= details.clientWidth + 1,
          'Track details overflow at ' + width
        );
        const scroller = document.querySelector('.files-list, .playlist-list');
        const rowNodes = [...scroller.querySelectorAll('.item')];
        assert(rowNodes.length === 3, 'Virtualized alignment fixture rows missing');
        for (const row of rowNodes.slice(1))
          assert(
            Math.abs(
              row.getBoundingClientRect().height - rowNodes[0].getBoundingClientRect().height
            ) < 1,
            'Rows have different heights'
          );
        if (width >= 600) {
          assert(
            scroller.scrollWidth > scroller.clientWidth,
            'Expanded list has no horizontal scrolling'
          );
          const labels = [...rowNodes[0].querySelectorAll('[data-field]')]
            .filter((field) => field.getBoundingClientRect().width > 0)
            .map((field) => field.dataset.field);
          const firstTop = rowNodes[0].getBoundingClientRect().top;
          for (const label of labels) {
            const first = rowNodes[0].querySelector('[data-field="' + label + '"]');
            const x = first.getBoundingClientRect().x;
            for (const row of rowNodes.slice(1)) {
              const cell = row.querySelector('[data-field="' + label + '"]');
              const rect = cell.getBoundingClientRect();
              assert(
                Math.abs(rect.x - x) < 1,
                label +
                  ' column is misaligned ' +
                  JSON.stringify({
                    width,
                    type,
                    x,
                    actual: rect.x,
                    rowWidth: row.getBoundingClientRect().width,
                    columns: getComputedStyle(row).gridTemplateColumns
                  })
              );
              assert(
                Math.abs(
                  rect.top -
                    row.getBoundingClientRect().top -
                    (first.getBoundingClientRect().top - firstTop)
                ) < 1,
                label + ' vertical alignment varies between rows'
              );
            }
          }
          assert(
            rowNodes[1].querySelector('[data-field="Duration"] .track-field-value').textContent ===
              '—',
            'Blank field did not retain its column'
          );
          scroller.scrollLeft = scroller.scrollWidth;
          await wait();
          const finalField = rowNodes[0].querySelector(
            width >= 1400
              ? '[data-field="Location"]'
              : width >= 960
                ? '[data-field="Sample rate"]'
                : '[data-field="Genre"]'
          );
          const cell = finalField.getBoundingClientRect(),
            viewport = scroller.getBoundingClientRect();
          assert(
            cell.right > viewport.left && cell.left < viewport.right,
            'Horizontal scroll cannot reach final column'
          );
          scroller.scrollLeft = 0;
        }
        const nav = document.querySelector('.main-nav'),
          drag = document.querySelector('.main-nav-drag'),
          r = drag.getBoundingClientRect();
        assert(
          r.width >= 32 && getComputedStyle(drag).webkitAppRegion === 'drag',
          'No native drag space'
        );
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        assert(hit === drag, 'Expanded rows overlap the title drag space');
        assert(
          getComputedStyle(document.querySelector('.main-nav--right')).webkitAppRegion ===
            'no-drag',
          'Window buttons overlap drag region'
        );
        assert(nav.scrollWidth <= nav.clientWidth + 1, 'Title bar overflow');
      }
  results.push(
    'PASS responsive Tracks/Playlist rows at 400, 720, 1100 and 1550px in light/dark themes'
  );
  results.push('PASS title-bar drag region stays uncovered with 32 expanded album tracks');
  return results;
};
window.showListLayout = async (width, theme) => {
  document.documentElement.className = theme;
  await act(async () => root.render(<Layout width={width} theme={theme} />));
  await wait();
  document.querySelector('.files-list, .playlist-list').scrollLeft = 0;
  await wait();
};
