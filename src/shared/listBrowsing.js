export const listBrowseDefaults = Object.freeze({
  tracksSearchTerm: '',
  tracksSearchField: 'metadata',
  tracksSearchDraftField: 'metadata',
  albumsSearchTerm: '',
  expandedAlbums: [],
  filesSortType: 'DESC',
  albumsSortType: 'DESC',
  resetKey: '',
  albumsResetKey: ''
});
export function validListBrowse(field, value) {
  if (!Object.hasOwn(listBrowseDefaults, field)) return false;
  if (field === 'expandedAlbums')
    return (
      Array.isArray(value) &&
      value.length <= 100000 &&
      value.every((path) => typeof path === 'string' && path.length <= 8192)
    );
  if (field.endsWith('SortType')) return ['ASC', 'DESC'].includes(value);
  if (field.endsWith('Field')) return ['metadata', 'genre'].includes(value);
  return typeof value === 'string' && value.length <= 8192;
}
