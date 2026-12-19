/* global Audio, window, document, DataTransfer, DragEvent */
/* eslint-disable react-refresh/only-export-components -- Disposable renderer fixture. */
import React, { useReducer } from 'react';
import { createRoot } from 'react-dom/client';
import { MainAudioContext } from '../src/renderer/src/mainAudioContext';
import reducer from '../src/renderer/src/audioPlayerReducer';
import useMusicDrop from '../src/renderer/src/hooks/useMusicDrop';
import Player from '../src/renderer/src/components/Player';
import Item from '../src/renderer/src/components/Item';
import { ContextMenuListener } from '../src/renderer/src/ContextMenuListener';
import MusicNotice from '../src/renderer/src/components/MusicNotice';
import { streamingUrl } from '../src/shared/streamingUrl';

const audio = new Audio();
function Fixture() {
  const [state, dispatch] = useReducer(reducer, {
    mainTheme: 'basic',
    player: true,
    home: false,
    minimalmode: false,
    library: true,
    audioRef: { current: audio },
    title: '',
    artist: '',
    album: '',
    cover: 'not available',
    duration: '',
    volume: 0.5,
    pause: true,
    playbackRequest: 0,
    playlistTracks: [],
    tracks: [],
    listSelections: {},
    trackProblems: {},
    activeList: '',
    active: ''
  });
  const drop = useMusicDrop(state, dispatch);
  window.dropSnapshot = () => ({
    active: state.active,
    request: state.playbackRequest,
    pause: state.pause,
    tracks: state.playlistTracks,
    minimalmode: state.minimalmode,
    library: state.library,
    miniModePlaylist: state.miniModePlaylist,
    notice: state.musicNotice
  });
  window.dropDispatch = dispatch;
  return (
    <MainAudioContext.Provider value={{ state, dispatch }}>
      <ContextMenuListener>
        <div
          data-file-drop-target={drop.target || undefined}
          onDrop={drop.onDrop}
          onDragOver={drop.onDragOver}
          onDragLeave={drop.onDragLeave}
        >
          <Player onExpandArtwork={() => {}} />
          <div
            data-music-drop="playlist"
            className="playlist"
            style={{ position: 'absolute', left: 420, top: 0, width: 450, minHeight: 300 }}
          >
            {state.playlistTracks.map((track, index) => (
              <Item
                key={index}
                type="playlist"
                track={track}
                divId={`${track.track_id}--item-div`}
                id={track.track_id}
                href={track.track_id}
                title={track.title}
                data-val={index}
              />
            ))}
          </div>
          <MusicNotice />
        </div>
      </ContextMenuListener>
    </MainAudioContext.Provider>
  );
}
createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Fixture />
  </React.StrictMode>
);
window.performFileDrop = (selector) => {
  const data = new DataTransfer();
  for (const file of document.querySelector('input').files) data.items.add(file);
  const target = document.querySelector(selector);
  target.dispatchEvent(
    new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data })
  );
  target.dispatchEvent(
    new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
  );
};
window.probeDroppedAudio = async () => {
  const probe = new Audio();
  try {
    await new Promise((resolve, reject) => {
      probe.onloadedmetadata = resolve;
      probe.onerror = () => reject(new Error('Dropped audio failed to load'));
      probe.src = streamingUrl(window.dropSnapshot().tracks[0].audiotrack);
    });
    return probe.duration;
  } finally {
    probe.pause();
    probe.removeAttribute('src');
    probe.load();
  }
};
