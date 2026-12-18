// File types advertised to Explorer; playback uses the user's selected engine.
const audio = ['mp3', 'flac', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac', 'ape', 'dsf'];
const playlists = ['m3u', 'm3u8'];
module.exports = { audio, playlists, extensions: [...audio, ...playlists] };
