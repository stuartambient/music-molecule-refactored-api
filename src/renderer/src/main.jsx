import Equalizer from './Equalizer';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { AudioPlayerProvider } from './AudioPlayerProvider'; // Import the provider
import { ContextMenuListener } from './ContextMenuListener';
import { StartupGuard } from './StartupGuard';
import './assets/index.css';
import App from './App';
import CompactLists from './CompactLists';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {window.equalizerWindow ? (
      window.attachedEqualizer ? (
        <div className="docked-equalizer-panel attached-equalizer-panel">
          <Equalizer
            embedded
            attached
            onClose={() => {
              void window.ipcApi.closeAttachedEqualizer().catch(() => {});
            }}
          />
        </div>
      ) : (
        <Equalizer />
      )
    ) : window.compactListsWindow ? (
      <CompactLists />
    ) : (
      <StartupGuard>
        <AudioPlayerProvider>
          <ContextMenuListener>
            <App />
          </ContextMenuListener>
        </AudioPlayerProvider>
      </StartupGuard>
    )}
  </React.StrictMode>
);
