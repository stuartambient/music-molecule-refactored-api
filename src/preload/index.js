import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { createMusicDropBridge } from './musicDropBridge.js';
import { createBridge } from './createBridge.js';
const argument = process.argv.find((arg) => arg.startsWith('--mainTheme='));
contextBridge.exposeInMainWorld(
  'initialMainTheme',
  argument ? argument.slice('--mainTheme='.length) : 'basic'
);
contextBridge.exposeInMainWorld('testProfile', process.argv.includes('--test-profile'));
const role = process.argv.includes('--window-role=recovery')
  ? 'recovery'
  : process.argv.includes('--window-role=equalizer')
    ? 'equalizer'
    : process.argv.includes('--window-role=lists')
      ? 'lists'
      : 'main';
contextBridge.exposeInMainWorld('equalizerWindow', role === 'equalizer');
contextBridge.exposeInMainWorld('attachedEqualizer', role === 'equalizer' && process.argv.includes('--equalizer-attached'));
contextBridge.exposeInMainWorld('compactListsWindow', role === 'lists');
contextBridge.exposeInMainWorld(
  'ipcApi',
  Object.freeze({
    ...createBridge(ipcRenderer, role),
    ...(['main', 'lists'].includes(role)
      ? { dropMusicFiles: createMusicDropBridge(ipcRenderer, webUtils) }
      : {})
  })
);
