import { contextBridge, ipcRenderer } from 'electron';
import { createBridge } from './createBridge.js';
contextBridge.exposeInMainWorld('trayApi', createBridge(ipcRenderer, 'tray'));
