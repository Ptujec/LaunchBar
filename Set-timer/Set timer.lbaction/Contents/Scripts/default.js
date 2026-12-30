/* 
Set timer Action for LaunchBar
by Christian Bender (@ptujec)
2026-12-30

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

const SHORTCUT_NAME = 'Set timer';
const INSTALL_URL =
  'https://www.icloud.com/shortcuts/6769921fa76d437faa22bec595020ede';
const UNIT_SECONDS = { h: 3600, m: 60, s: 1 };

function run(argument) {
  const shortcuts = LaunchBar.execute('/usr/bin/shortcuts', 'list').split('\n');

  if (!shortcuts.includes(SHORTCUT_NAME)) {
    const response = LaunchBar.alert(
      'Shortcut missing!',
      `The action needs the shortcut named "${SHORTCUT_NAME}" to run properly. Do you want to install it now?`,
      'Yes',
      'Cancel',
    );
    if (response === 0) LaunchBar.openURL(INSTALL_URL);
    return;
  }

  const input = argument.trim().replace(',', '.');
  const [, amount, unit = 'm'] = input.match(/(\d+(?:\.\d+)?)([msh])?/i) ?? [];
  if (amount === undefined) return;

  LaunchBar.hide();

  const seconds = Number(amount) * UNIT_SECONDS[unit.toLowerCase()];
  LaunchBar.executeAppleScript(
    `tell application "Shortcuts Events" to run shortcut "Set timer" with input "${seconds}"`,
  );
}
