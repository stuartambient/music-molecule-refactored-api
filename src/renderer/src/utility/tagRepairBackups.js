import { useSyncExternalStore } from 'react';

let records = [];
let api;
let request;
let again = false;
let unsubscribe;
const listeners = new Set();
const snapshot = () => records;
const refresh = () => {
  if (!api?.getTagRepairBackups) return;
  if (request) {
    again = true;
    return;
  }
  const owner = api;
  request = Promise.resolve()
    .then(() => owner.getTagRepairBackups())
    .then((result) => {
      if (owner !== api) return;
      records = Array.isArray(result) ? result : [];
      listeners.forEach((listener) => listener());
    })
    .catch(() => {
      /* The restore action itself reports missing/unreadable backups. */
    })
    .finally(() => {
      request = null;
      if (again) {
        again = false;
        refresh();
      }
    });
};
const subscribe = (listener) => {
  listeners.add(listener);
  if (listeners.size === 1) {
    if (api !== window.tagEditApi) records = [];
    api = window.tagEditApi;
    unsubscribe = api?.on?.('updated-tags', (message) => {
      if (message?.status && message.status !== 'starting') refresh();
    });
    refresh();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      unsubscribe?.();
      unsubscribe = null;
    }
  };
};
export const useTagRepairBackups = () => useSyncExternalStore(subscribe, snapshot);
