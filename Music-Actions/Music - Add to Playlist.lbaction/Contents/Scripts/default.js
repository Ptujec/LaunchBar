String.prototype.localizationTable = 'default';

const plistPath =
  '~/Library/Application Support/LaunchBar/Action Support/ptujec.LaunchBar.action.MusicAddToPlaylist/Preferences.plist';

const musicResourcesPath = '/System/Applications/Music.app/Contents/Resources';

// Nib IDs in MainMenu.strings; English has no strings file, so it is the fallback.
const musicMenuItems = {
  song: { id: 'NZB-yq-3hq.title', english: 'Song' },
  controls: { id: 'sCo-VS-7nt.title', english: 'Controls' },
  addToPlaylist: { id: 'DcO-0u-ccD.title', english: 'Add to Playlist' },
  goToCurrentSong: { id: 'eY3-8o-VE6.title', english: 'Go to Current Song' },
};

function run() {
  const plist = File.readPlist(plistPath);

  const recentName = plist.recent_playlist || '';

  const allPlaylists = LaunchBar.executeAppleScript(
    `
    tell application "Music" to set _playlists to name of every user playlist whose smart is false

    set AppleScript's text item delimiters to linefeed
    set _lines to _playlists as text
    set AppleScript's text item delimiters to ""

    return _lines
  `,
  )
    .trim()
    .split('\n');

  const playlists =
    recentName && allPlaylists.includes(recentName)
      ? [
          recentName,
          ...allPlaylists.filter((playlist) => playlist !== recentName),
        ]
      : allPlaylists;

  return playlists.map((playlist) => {
    return {
      title: playlist,
      icon: 'plTemplate',
      badge: playlist === recentName ? 'last used'.localize() : undefined,
      action: 'addToPlaylist',
      actionArgument: playlist,
      actionRunsInBackground: true,
    };
  });
}

function addToPlaylist(playlist) {
  LaunchBar.hide();

  const music = musicStrings();
  const appleScript = `
  tell application "System Events" 
    click menu item "${music.goToCurrentSong}" of menu "${music.controls}" of menu bar item "${music.controls}" of menu bar 1 of application process "Music"

    delay 0.1

    click last button of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music"
    
    delay 0.1
    
    click menu item "${playlist}" of menu "${music.addToPlaylist}" of menu item "${music.addToPlaylist}" of menu "${music.song}" of menu bar item "${music.song}" of menu bar 1 of application process "Music"
  
    delay 0.1

    set _outline to outline 1 of scroll area 1 of splitter group 1 of window "${music.windowName}" of application process "Music"
	  select (first row of _outline whose name of UI element 1 is "${playlist}")
  end tell

  tell application "Music" to activate
  `;

  LaunchBar.log(appleScript);

  LaunchBar.executeAppleScript(appleScript);
  File.writePlist({ recent_playlist: playlist }, plistPath);
}

function musicStrings() {
  const language = musicLanguage();
  const mainMenuPath = `${musicResourcesPath}/${language}.lproj/MainMenu.strings`;
  const mainMenu = File.exists(mainMenuPath)
    ? File.readPlist(mainMenuPath)
    : {};
  const infoPlist =
    File.readPlist(`${musicResourcesPath}/InfoPlist.loctable`)[language] || {};

  const strings = { windowName: infoPlist.CFBundleDisplayName || 'Music' };
  for (const [name, item] of Object.entries(musicMenuItems)) {
    strings[name] = mainMenu[item.id] || item.english;
  }
  return strings;
}

function musicLanguage() {
  const preferencesPath = `${LaunchBar.homeDirectory}/Library/Preferences/com.apple.Music.plist`;
  const preferences = File.exists(preferencesPath)
    ? File.readPlist(preferencesPath)
    : {};
  const candidates = preferences.AppleLanguages || [LaunchBar.currentLocale];

  for (const candidate of candidates) {
    const name = candidate.replace(/-/g, '_');
    for (const language of [name, name.split('_')[0]]) {
      if (File.isDirectory(`${musicResourcesPath}/${language}.lproj`)) {
        return language;
      }
    }
  }
  return 'en';
}
