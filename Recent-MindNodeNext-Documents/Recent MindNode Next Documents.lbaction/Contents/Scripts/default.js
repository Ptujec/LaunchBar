/*
Recent MindNode Next Documents Action for LaunchBar
by Christian Bender (@ptujec)
2026-12-02

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

String.prototype.localizationTable = 'default';

const snapshotPath = `${LaunchBar.homeDirectory}/Library/Containers/com.ideasoncanvas.mindnode/Data/Library/Application Support/MindNode/MindNode Library.mindnodelibrary/Caches/DocumentsMetadataSnapshot.json`;

function run() {
  const darkMode =
    File.readPlist('~/Library/Preferences/.GlobalPreferences.plist')
      .AppleInterfaceStyle === 'Dark'; // takes a few seconds to update after changing

  const preview = darkMode ? 'darkPreview' : 'lightPreview';

  if (!File.exists(snapshotPath)) {
    return { title: 'No snapshot', icon: 'alert' };
  }

  const maxItems = LaunchBar.options.commandKey ? Infinity : 200;
  const snapshotData = File.readJSON(snapshotPath) || { documents: {} };

  return Object.values(snapshotData.documents)
    .filter((obj) => !obj.isTrashed && obj.title)
    .sort(
      (a, b) =>
        (b.lastViewedDate ?? -Infinity) - (a.lastViewedDate ?? -Infinity),
    )
    .slice(0, maxItems)
    .map((obj) => {
      let previewPath = File.pathForFileURL(obj[preview].fullSizeURL);

      if (!File.exists(previewPath)) {
        const altPreview = darkMode ? 'lightPreview' : 'darkPreview';
        previewPath = File.pathForFileURL(obj[altPreview].fullSizeURL);
        if (!File.exists(previewPath)) previewPath = undefined;
      }

      const lastModifiedDate = LaunchBar.formatDate(
        new Date((obj.lastModifiedDate + 978307200) * 1000),
        {
          relativeDateFormatting: true,
          timeStyle: 'short',
          dateStyle: 'short',
        },
      );

      const cloudKitShareID = obj.shareURL?.match(/share\/([^#]+)/)?.[1];

      const aliasString = `{"documentLink":{"documentID":"${obj.id}","cloudKitShareID":"${cloudKitShareID}","documentTitle":"${obj.title}"}}`;

      return {
        title: obj.title,
        subtitle: lastModifiedDate,
        // alwaysShowsSubtitle: true,
        icon: 'mindnodeDocument', // 'com.ideasoncanvas.mindnode',
        path: previewPath,
        action: 'open',
        actionArgument: {
          url: `https://mindnode.com/document/${obj.id}`,
          title: obj.title,
          aliasString,
        },
        actionRunsInBackground: true,
      };
    });
}

function open({ url, title, aliasString }) {
  LaunchBar.hide();
  if (LaunchBar.options.alternateKey)
    return LaunchBar.paste(`[${title}](${url})`);
  if (LaunchBar.options.controlKey) {
    // LaunchBar.alert(aliasString);
    // LaunchBar.paste(title);
    const dir = getDir()?.trim();
    const fileLocation = `${dir}${title}.mindnodealias`;
    File.writeText(aliasString, fileLocation);
    return;
  }
  if (LaunchBar.options.shiftKey)
    return LaunchBar.paste(url + '#' + title.replace(/ /g, '_'));
  if (LaunchBar.options.commandKey) {
    LaunchBar.executeAppleScript(`
        tell application id "com.ideasoncanvas.mindnode" to activate
        delay 1
        tell application "System Events"
          keystroke "o" using {command down}
          delay 1
          keystroke "f" using {command down}
          delay 0.4
          keystroke "a" using {command down}
        end tell

	      delay 0.2
        tell application "LaunchBar" to perform action "Copy and Paste" with string "${title}"
      `);

    LaunchBar.performAction('Max Window Toggle', 'always');

    return;
  }

  // NOTE: The AppleScript is a workaround for a bug when no windows are open in MindNode
  LaunchBar.executeAppleScript(`
      tell application "System Events"
	      set _ws to windows of application process "MindNode"
	      if (count of _ws) is 0 then
		      click menu item "Öffnen …" of menu "Ablage" of menu bar item "Ablage" of menu bar 1 of application process "MindNode" of application "System Events"
	      end if
      end tell
    `);

  LaunchBar.openURL(url, 'com.ideasoncanvas.mindnode');
  maxWindow();
}

// HELPER FUNCTIONS

function getDir() {
  return LaunchBar.executeAppleScript(`
      tell application "Finder"
		    activate
		    if exists Finder window 1 then
			    set currentDir to target of Finder window 1 as alias
		    else
			    set currentDir to desktop as alias
		    end if
	    end tell
      return POSIX path of currentDir
    `);
}

function maxWindow() {
  LaunchBar.executeAppleScript(`
    tell application id "com.ideasoncanvas.mindnode" to activate
    delay 0.4
    tell application "LaunchBar" to perform action "Max Window Toggle" with string "always"
    `);
}
