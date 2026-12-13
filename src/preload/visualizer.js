import { contextBridge, ipcRenderer } from 'electron';
import { createBridge } from './createBridge.js';
contextBridge.exposeInMainWorld('visualizerApi', createBridge(ipcRenderer, 'visualizer'));
