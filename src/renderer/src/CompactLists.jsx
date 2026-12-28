import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mainThemes, normalizeMainTheme } from '../../shared/themePreferences';
import { useAudioPlayer as useContextValue } from './mainAudioContext';
import { VscChromeMaximize, VscChromeRestore } from 'react-icons/vsc';
import { MainAudioContext } from './mainAudioContext';
import audioPlayerReducer from './audioPlayerReducer';
import InfiniteList from './components/InfiniteList';
import MusicNotice from './components/MusicNotice';
import PlaybackError from './components/PlaybackError';
import useMusicDrop from './hooks/useMusicDrop';
import './App.css';
import './appstyles/mainThemes.css';
import './style/CompactLists.css';
export default function CompactLists() {
  const [view, setView] = useState(null);
  const current = useRef(null),
    pending = useRef(0),
    epoch = useRef(0),
    remote = useRef({});
  const dispatch = useCallback((action) => {
    if (!current.current?.active) return;
    const id = ++pending.current;
    // Local reducer preserves array identity for streaming Playlist loads. The
    // acknowledged owner snapshot remains authoritative (including errors/EOF).
    setView((previous) => {
      const state = audioPlayerReducer(previous.state, action);
      current.current = { ...previous, state };
      return current.current;
    });
    window.ipcApi.companionListsAction({ action, id, epoch: epoch.current });
  }, []);
  useEffect(() => {
    const off = window.ipcApi.on('companion-lists-state', (message) => {
      remote.current = message.full ? message.state : { ...remote.current, ...message.state };
      if (message.epoch !== epoch.current) {
        pending.current = message.ack;
        epoch.current = message.epoch;
      }
      if (message.ack < pending.current && message.active) return;
      setView((previous) => {
        const state = { ...remote.current };
        // Keep arrays from an optimistic load when the owner accepted them intact.
        for (const key of ['playlistTracks', 'tracks', 'albums']) {
          if (
            previous?.state[key] &&
            Object.hasOwn(message.state, key) &&
            JSON.stringify(previous.state[key]) === JSON.stringify(state[key])
          ) {
            state[key] = previous.state[key];
            remote.current[key] = state[key];
          }
        }
        const next = { ...message, state: !message.active && previous ? previous.state : state };
        current.current = next;
        return next;
      });
    });
    window.ipcApi.companionListsReady();
    return off;
  }, []);
  const theme = normalizeMainTheme(view?.state.mainTheme || window.initialMainTheme);
  useLayoutEffect(() => {
    document.documentElement.classList.remove(...mainThemes);
    document.documentElement.classList.add(theme);
  }, [theme]);
  if (!view) return <div className="compact-lists-loading">Opening Lists…</div>;
  return (
    <MainAudioContext.Provider
      value={{ state: view.state, dispatch, startupReady: true, remoteLists: true }}
    >
      <ListsSurface
        active={view.active}
        epoch={view.epoch}
        docked={view.docked !== false}
        maximized={!!view.maximized}
      />
    </MainAudioContext.Provider>
  );
}
function ListsSurface({ active, epoch, docked, maximized }) {
  const { state, dispatch } = useContextValue();
  const drop = useMusicDrop(state, dispatch);
  return (
    <div
      className={'container container-mini-expanded compact-lists ' + state.mainTheme}
      data-docked={docked}
      data-file-drop-target={drop.target || undefined}
      onDragOver={drop.onDragOver}
      onDragLeave={drop.onDragLeave}
      onDrop={drop.onDrop}
    >
      <header
        className="compact-lists-header"
        title={docked ? 'Drag to move Compact and Lists' : 'Drag to move Lists'}
      >
        <span>
          music molecule <b>/ Lists</b>
        </span>
        <div className="compact-lists-window-actions">
          <button
            className="compact-lists-dock"
            type="button"
            aria-label={docked ? 'Detach Lists' : 'Dock to Compact'}
            title={docked ? 'Detach Lists to move it independently' : 'Dock to Compact'}
            onClick={() => window.ipcApi.companionListsDock(!docked)}
          >
            {docked ? 'Detach' : 'Dock'}
          </button>
          {!docked && (
            <button
              className="compact-lists-maximize"
              type="button"
              aria-label={maximized ? 'Restore Lists' : 'Maximize Lists'}
              title={maximized ? 'Restore Lists' : 'Maximize Lists'}
              onClick={() => window.ipcApi.companionListsMaximize()}
            >
              {maximized ? <VscChromeRestore /> : <VscChromeMaximize />}
            </button>
          )}
          <button
            className="compact-lists-hide"
            type="button"
            aria-label="Hide Lists"
            title="Hide Lists — playback continues"
            onClick={() => window.ipcApi.companionListsHide()}
          >
            ×
          </button>
        </div>
      </header>
      <InfiniteList active={active} queryActive={false} surfaceEpoch={epoch} />
      <MusicNotice />
      <PlaybackError />
    </div>
  );
}
