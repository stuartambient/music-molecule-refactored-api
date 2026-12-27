import { useCallback } from 'react';
import { useAudioPlayer } from '../mainAudioContext';
import { listBrowseDefaults } from '../../../shared/listBrowsing';
export default function useListBrowse(field) {
  const { state, dispatch } = useAudioPlayer();
  const value = state.listBrowsing?.[field] ?? listBrowseDefaults[field];
  const setValue = useCallback(
    (next) =>
      dispatch({
        type: 'list-browse',
        field,
        value: typeof next === 'function' ? next(value) : next
      }),
    [dispatch, field, value]
  );
  return [value, setValue];
}
