/* global __MUSIC_MOLECULE_BEATDROP_ENABLED__ */
// Release channels can omit the optional native visualizer without changing dev behavior.
export const beatdropAvailable =
  typeof __MUSIC_MOLECULE_BEATDROP_ENABLED__ === 'undefined' ||
  __MUSIC_MOLECULE_BEATDROP_ENABLED__ !== false;
