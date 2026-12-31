String.prototype.localizationTable = 'default';

const musicResourcesPath = '/System/Applications/Music.app/Contents/Resources';

// Nib IDs in MainMenu.strings; English has no strings file, so it is the fallback.
const musicMenuItems = {
  song: { id: 'NZB-yq-3hq.title', english: 'Song' },
  controls: { id: 'sCo-VS-7nt.title', english: 'Controls' },
  addToPlaylist: { id: 'DcO-0u-ccD.title', english: 'Add to Playlist' },
  goToCurrentSong: { id: 'eY3-8o-VE6.title', english: 'Go to Current Song' },
  back: { id: 'sgB-uN-dqZ.title', english: 'Back' },
};

function run() {
  if (LaunchBar.options.alternateKey) return settings();

  const recentName = Action.preferences.recent_playlist || '';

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
    .split('\n')
    .filter((playlist) => playlist !== 'LaunchBar');

  if (recentName && !allPlaylists.includes(recentName)) {
    Action.preferences.recent_playlist = undefined;
  }

  const playlists =
    recentName && allPlaylists.includes(recentName)
      ? [
          recentName,
          ...allPlaylists.filter((playlist) => playlist !== recentName),
        ]
      : allPlaylists;

  return [
    ...playlists.map((playlist) => {
      return {
        title: playlist,
        icon: 'addToPlaylistTemplate',
        badge: playlist === recentName ? 'Recent'.localize() : undefined,
        action: 'addToPlaylist',
        actionArgument: playlist,
        actionRunsInBackground: true,
      };
    }),
    {
      title: musicStrings().newPlaylist,
      icon: 'addTemplate',
      action: 'newPlaylist',
      actionRunsInBackground: true,
    },
  ];
}

function addToPlaylist(playlist) {
  LaunchBar.hide();

  const reveal = LaunchBar.options.commandKey
    ? !revealPreference()
    : revealPreference();
  const music = musicStrings();
  const appleScript = `
  tell application "System Events" 
    set _music_is_frontmost to frontmost of application process "Music"
    set visible of application process "Music" to true

    click last button of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music"
    delay 0.1
    
	  click menu item "${music.addToPlaylist}" of menu 1 of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music" 
	  delay 0.1
	
	  click menu item "${playlist}" of menu "${music.addToPlaylist}" of menu item "${music.addToPlaylist}" of menu 1 of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music"
    
    if not ${reveal} and not _music_is_frontmost then
      delay 0.5
      set visible of application process "Music" to false
    end if

    if ${reveal} then
      delay 0.1

      set _outline to outline 1 of scroll area 1 of splitter group 1 of window "${music.windowName}" of application process "Music"
	    select (first row of _outline whose name of UI element 1 is "${playlist}")
      
      delay 0.6
      
      repeat
        try
          set _back_button to first button of toolbar 1 of window "${music.windowName}" of application process "Music" of application "System Events" whose description is "${music.back}"
          click _back_button
          delay 1
        on error
          exit repeat
        end try
      end repeat

      if not _music_is_frontmost then
        tell application "Music" to activate
      end if
    end if
  end tell
  `;

  LaunchBar.log(appleScript);

  LaunchBar.executeAppleScript(appleScript);
  Action.preferences.recent_playlist = playlist;
}

function newPlaylist() {
  LaunchBar.hide();

  const music = musicStrings();
  const appleScript = `
  tell application "Music" to activate
  tell application "System Events"
    click last button of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music"
    delay 0.1

    click menu item "${music.newPlaylist}" of menu "${music.addToPlaylist}" of menu item "${music.addToPlaylist}" of menu 1 of group 1 of group 1 of group 1 of group 2 of splitter group 1 of window "${music.windowName}" of application process "Music"
  end tell
  `;

  LaunchBar.log(appleScript);

  LaunchBar.executeAppleScript(appleScript);
}

function settings() {
  return [
    {
      title: 'Reveal Playlist After Adding'.localize(),
      icon: revealPreference() ? 'checkTemplate' : 'circleTemplate',
      action: 'toggleReveal',
    },
  ];
}

function toggleReveal() {
  Action.preferences.reveal_playlist = !revealPreference();
  return settings();
}

function revealPreference() {
  return Boolean(Action.preferences.reveal_playlist);
}

function musicStrings() {
  const language = musicLanguage();
  const mainMenuPath = `${musicResourcesPath}/${language}.lproj/MainMenu.strings`;
  const mainMenu = File.exists(mainMenuPath)
    ? File.readPlist(mainMenuPath)
    : {};
  const infoPlist =
    File.readPlist(`${musicResourcesPath}/InfoPlist.loctable`)[language] || {};
  const localizablePath = `${musicResourcesPath}/${language}.lproj/Localizable.strings`;
  const localizable = File.exists(localizablePath)
    ? File.readPlist(localizablePath)
    : {};
  const strings = { windowName: infoPlist.CFBundleDisplayName || 'Music' };
  for (const [name, item] of Object.entries(musicMenuItems)) {
    strings[name] = mainMenu[item.id] || item.english;
  }
  strings.newPlaylist = localizable.b3bzt04yr8 || 'New Playlist';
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
