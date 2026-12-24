/* global window, document, DataTransfer, DragEvent, KeyboardEvent, setTimeout */
import { act, useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { Virtuoso } from 'react-virtuoso';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import Item from '../src/renderer/src/components/Item';
import Controls from '../src/renderer/src/components/Controls';
import usePlaylistReorder from '../src/renderer/src/hooks/usePlaylistReorder';
import { shuffledPlaylistOrder } from '../src/renderer/src/utility/playlistOrder';
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const assert = (value, message) => {
  if (!value) throw Error(message);
};
const tracks = Array.from({ length: 6 }, (_, i) => ({
  track_id: String(i),
  audiotrack: `C:/Test/${i}.flac`,
  title: `Track ${i}`
}));
let current, send;
export function App() {
  const [state, dispatch] = useReducer(reducer, {
    playlistTracks: tracks,
    listType: 'playlist',
    player: true,
    library: true,
    mainTheme: 'basic',
    pause: false,
    active: '2',
    activeList: 'playlistActive',
    newtrack: 2,
    playbackTrack: tracks[2],
    playbackQueue: tracks,
    playbackRequest: 8,
    listSelections: { playlistActive: { trackId: '2', index: 2 } }
  });
  current = state;
  send = dispatch;
  const reorder = usePlaylistReorder(state.playlistTracks, dispatch, state.playlistLoading);
  return (
    <MainAudioContext.Provider value={{ state, dispatch }}>
      <Controls
        handlePlayerControls={(event) => {
          if (event.target.closest('#shuffle'))
            dispatch({
              type: 'playlist-shuffle',
              expectedPlaylist: state.playlistTracks,
              order: shuffledPlaylistOrder(state.playlistTracks.length, () => 0.1)
            });
        }}
      />
      <Virtuoso
        className="playlist-list"
        defaultItemHeight={80}
        initialItemCount={6}
        style={{ height: 520, width: 380 }}
        data={state.playlistTracks}
        itemContent={(i, track) => (
          <Item
            type="playlist"
            reorder={reorder}
            data-val={i}
            id={track.track_id}
            divId={`${track.track_id}--item-div`}
            track={track}
            artist="Performer"
            title={track.title}
            album="Album"
            audiofile={track.audiotrack}
            href="#"
            showSelectionPlay
            isSelected={state.newtrack === i}
          />
        )}
      />
    </MainAudioContext.Provider>
  );
}
const rows = () => [...document.querySelectorAll('[data-playlist-row]')];
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}
window.runPlaylistCases = async () => {
  const root = createRoot(document.getElementById('root'));
  await act(async () => root.render(<App />));
  await settle();
  assert(
    rows().length === 6,
    'Virtualized rows did not render: ' +
      rows().length +
      ' ' +
      document.querySelector('.playlist-list')?.outerHTML.slice(0, 1200)
  );
  const before = current.playlistTracks;
  await act(async () => document.querySelector('#shuffle').click());
  await settle();
  assert(
    current.playlistTracks !== before && current.playlistTracks.length === 6,
    'Shuffle control did not reorder actual rows'
  );
  assert(
    current.playlistTracks[current.newtrack].track_id === '2' &&
      current.playbackRequest === 8 &&
      !current.pause,
    'Shuffle changed playback'
  );
  assert(
    document.querySelector('#shuffle').classList.contains('on'),
    'Shuffle icon did not turn on'
  );
  assert(
    document.querySelector('#shuffle').title.includes('restore playlist order'),
    'Restore tooltip missing'
  );
  await act(async () => document.querySelector('#shuffle').click());
  await settle();
  assert(
    current.playlistTracks.every((track, index) => track === before[index]),
    'Second click did not restore prior order'
  );
  assert(
    !current.playlistShuffle && !document.querySelector('#shuffle').classList.contains('on'),
    'Shuffle icon stayed on'
  );
  assert(
    current.newtrack === 2 && current.playbackRequest === 8,
    'Restoring order changed current playback'
  );
  await act(async () => document.querySelector('#shuffle').click());
  await settle();
  const moving = current.playlistTracks[0];
  const transfer = new DataTransfer();
  await act(async () =>
    rows()[0]
      .querySelector('.playlist-drag-handle')
      .dispatchEvent(
        new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: transfer })
      )
  );
  const last = rows().at(-1),
    rect = last.getBoundingClientRect();
  await act(async () =>
    last.dispatchEvent(
      new DragEvent('dragover', {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        clientY: rect.bottom - 1
      })
    )
  );
  assert(last.dataset.dropSide === 'after', 'Missing drop position marker');
  await act(async () =>
    last.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
        clientY: rect.bottom - 1
      })
    )
  );
  await settle();
  assert(current.playlistTracks.at(-1) === moving, 'Drag did not move first row to the end');
  assert(
    current.playlistTracks[current.newtrack].track_id === '2' && current.playbackRequest === 8,
    'Drag restarted or lost current track'
  );
  await act(async () =>
    rows()
      .at(-1)
      .querySelector('.playlist-drag-handle')
      .dispatchEvent(
        new KeyboardEvent('keydown', {
          bubbles: true,
          cancelable: true,
          altKey: true,
          key: 'ArrowUp'
        })
      )
  );
  await settle();
  assert(current.playlistTracks.at(-2) === moving, 'Keyboard reorder failed');
  assert(!current.playlistShuffle, 'Manual reorder did not turn shuffle off');
  const pending = current.playlistTracks;
  await act(async () => send({ type: 'playlist-loading', loading: true }));
  await act(async () => document.querySelector('#shuffle').click());
  assert(
    current.playlistTracks === pending && document.querySelector('.playlist-drag-handle').disabled,
    'Loading did not guard order edits'
  );
  await act(async () => send({ type: 'playlist-loading', loading: false }));
  const external = new DataTransfer();
  external.setData('text/plain', 'external');
  const event = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: external });
  await act(async () => rows()[0].dispatchEvent(event));
  assert(
    !event.defaultPrevented && current.playlistTracks === pending,
    'External file drop was consumed by row reordering'
  );
  return [
    'PASS Playlist shuffle, virtualized row drag/drop, drop marker and keyboard order',
    'PASS current playback preserved, loading guarded and external drops left available'
  ];
};
