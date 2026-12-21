import path from 'node:path';

export function appPaths({
  platform,
  env,
  home,
  appData,
  userData,
  logs,
  resources,
  testProfile = false,
  beatdropTestProfile = false,
  msixTestProfile = false,
  storeProfile = false
}) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const data =
    platform === 'win32'
      ? paths.join(appData, '..', 'Local', 'Music Molecule Data')
      : platform === 'linux'
        ? paths.join(
            env.XDG_DATA_HOME && paths.isAbsolute(env.XDG_DATA_HOME)
              ? env.XDG_DATA_HOME
              : paths.join(home, '.local', 'share'),
            'music-molecule'
          )
        : paths.join(appData, 'Music Molecule Data');
  if (storeProfile) {
    if (platform !== 'win32') throw new Error('The Store profile requires Windows.');
    const storeData = paths.join(appData, '..', 'Local', 'Music Molecule Store');
    return {
      testProfile: false,
      storeProfile: true,
      userData: paths.join(storeData, 'profile'),
      preferences: paths.join(storeData, 'preferences.json'),
      playlists: paths.join(storeData, 'playlists'),
      local: storeData,
      db: paths.join(storeData, 'music.db'),
      backups: paths.join(storeData, 'backups'),
      logs: paths.join(storeData, 'logs'),
      resources
    };
  }
  if (testProfile || msixTestProfile || beatdropTestProfile) {
    // The MSIX trial must never reuse an existing unpacked test or production profile.
    const override =
      msixTestProfile || beatdropTestProfile ? undefined : env.MUSIC_MOLECULE_TEST_DATA_DIR;
    if (override && !paths.isAbsolute(override))
      throw new Error('The test data directory must be an absolute path.');
    const testData =
      override ||
      (platform === 'win32'
        ? paths.join(
            appData,
            '..',
            'Local',
            beatdropTestProfile
              ? 'Music Molecule BeatDrop Test'
              : msixTestProfile
                ? 'Music Molecule MSIX Test'
                : 'Music Molecule Test'
          )
        : platform === 'linux'
          ? `${data}-test`
          : paths.join(appData, 'Music Molecule Test'));
    return {
      testProfile: true,
      userData: paths.join(testData, 'profile'),
      preferences: paths.join(testData, 'preferences.json'),
      playlists: paths.join(testData, 'playlists'),
      local: testData,
      db: paths.join(testData, 'music.db'),
      backups: paths.join(testData, 'backups'),
      logs: paths.join(testData, 'logs'),
      resources
    };
  }
  return {
    testProfile: false,
    userData,
    preferences: paths.join(userData, 'preferences.json'),
    playlists: paths.join(userData, 'playlists'),
    local: data,
    db: paths.join(data, 'music.db'),
    backups: paths.join(data, 'backups'),
    logs,
    resources
  };
}
