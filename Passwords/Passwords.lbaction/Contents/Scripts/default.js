/*
Passwords - 1Password 8 Action for LaunchBar
by Christian Bender (@ptujec)
2026-12-04

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE

Documentation:
  1Password:
  - https://developer.1password.com/docs/cli/create-item/#retrieve-an-item
  - https://developer.1password.com/docs/cli/reference/management-commands/item#item-get
  - https://github.com/dteare/opbookmarks#app-integration (for url schemes and autofill info)

  LaunchBar:
  - https://developer.obdev.at/launchbar-developer-documentation/#/javascript-launchbar
  - https://www.obdev.at/resources/launchbar/help/URLCommands.html

Alfed Workflow:
- https://github.com/alfredapp/1password-workflow
Raycast Extension:
- https://github.com/raycast/extensions/tree/a773745cd8555874d9d528c629308836d55ed6bf/extensions/1password/


TODO: Investigate why autofill links are not working (probably not the problem of the action itself) … ask 1Password support. https://www.1password.dev/cli // https://www.1password.community/developers-76
*/

String.prototype.localizationTable = 'default';

const localDataFile = `${Action.supportPath}/list`;
const op = File.exists('/opt/homebrew/bin/op')
  ? '/opt/homebrew/bin/op'
  : '/usr/local/bin/op';

function run() {
  const accountID = Action.preferences.accountID;

  if (
    !File.exists(op) ||
    !File.exists(localDataFile) ||
    !accountID ||
    LaunchBar.options.controlKey
  ) {
    const response = LaunchBar.alert(
      'First run info:'.localize(),
      '1) This action requires 1Password\'s CLI. Press "Open guide" for how to install and enable it.\n2) Then press "Get started" and choose your account.\nFor performance reasons the output is stored the action\'s support folder (~/Library/Application Support/LaunchBar/Action Support/ptujec.LaunchBar.action.Passwords/).\nRefresh data in action settings (⌥↩).'.localize(),
      'Open guide'.localize(),
      'Get started'.localize(),
      'Cancel'.localize(),
    );
    switch (response) {
      case 0:
        LaunchBar.openURL(
          'https://developer.1password.com/docs/cli/get-started#install',
        );
        break;
      case 1:
        return showAccounts();
      case 2:
        break;
    }
    return;
  }

  if (LaunchBar.options.alternateKey) {
    return settings();
  }

  const list = JSON.parse(
    File.readText(localDataFile).toStringFromBase64String(),
  );

  const items = list.map((item) => {
    const category = item.category.toLowerCase();
    const isFavorite = item.favorite === true;
    const hasIcon = File.exists(
      `${Action.path}/Contents/Resources/${category}.png`,
    );
    const primaryUrl = item.urls?.find((url) => url.primary === true);

    return {
      title: item.title,
      subtitle:
        item.additional_information === '—'
          ? undefined
          : item.additional_information,
      alwaysShowsSubtitle: true,
      label: item.vault.name,
      icon: isFavorite ? 'favorite' : hasIcon ? category : 'genericTemplate',
      action: 'actions',
      actionArgument: {
        id: item.id,
        category,
        vaultId: item.vault.id,
        url: primaryUrl?.href,
      },
      actionRunsInBackground: true,
      category,
      isFavorite,
      created: item.created_at,
    };
  });

  const lastUsedID = Action.preferences.lastUsedID;
  const isRecent = (item) => item.actionArgument.id === lastUsedID;

  const recent = items
    .filter(isRecent)
    .map((item) => ({ ...item, badge: 'Recent'.localize() }));

  const rest = items.filter((item) => !isRecent(item));

  const favorites = rest
    .filter((item) => item.isFavorite)
    .sort((a, b) => new Date(b.created) - new Date(a.created));

  const logins = rest
    .filter((item) => !item.isFavorite && item.category === 'login')
    .sort((a, b) => a.title.localeCompare(b.title));

  const others = rest
    .filter((item) => !item.isFavorite && item.category !== 'login')
    .sort(
      (a, b) => a.icon.localeCompare(b.icon) || a.title.localeCompare(b.title),
    );

  return [...recent, ...favorites, ...logins, ...others];
}

// MARK: SET UP AND MAINTAINANCE FUNCTIONS

function settings() {
  const browserIcon = Action.preferences.secondaryBrowser ?? 'browserTemplate';

  return [
    {
      title: 'Secondary browser'.localize(),
      icon: browserIcon,
      children: chooseSecondaryBrowser(),
    },
    {
      title: 'Choose account and update action data'.localize(),
      icon: 'accountsTemplate',
      action: 'showAccounts',
      // children: showAccounts(),
    },
    {
      title: 'Update action data'.localize(),
      icon: 'updateTemplate',
      action: 'updateLocalData',
      // actionRunsInBackground: true,
    },
    {
      title: 'Update 1Password CLI'.localize(),
      icon: 'cliTemplate',
      action: 'updateCLI',
      actionRunsInBackground: true,
    },
  ];
}

function showAccounts() {
  let accounts = LaunchBar.execute(op, 'account', 'list', '--format=json');

  if (accounts.trim() == '[]') {
    const response = LaunchBar.alert(
      'Something went wrong!'.localize(),
      "Please check if you have 1Password-CLI enabled in 1Password Settings/Developer.\nIf you have and it still doesn't work let me know.".localize(),
      'Open 1Password Settings'.localize(),
      'Report Issue'.localize(),
      'Cancel'.localize(),
    );
    switch (response) {
      case 0:
        LaunchBar.openURL('onepassword://settings');
        break;
      case 1:
        LaunchBar.openURL('https://github.com/Ptujec/LaunchBar/issues');
        break;
      case 2:
        break;
    }
    LaunchBar.hide();
    return;
  }

  accounts = JSON.parse(accounts);

  return accounts.map(function (item) {
    return {
      title: item.url,
      subtitle: item.email,
      icon:
        item.account_uuid == Action.preferences.accountID
          ? 'selectedAccountTemplate'
          : 'accountTemplate',
      badge: 'account'.localize(),
      action: 'setAccountID',
      actionArgument: item.account_uuid,
      actionRunsInBackground: true,
    };
  });
}

function setAccountID(accountID) {
  LaunchBar.hide();
  Action.preferences.accountID = accountID;
  updateLocalData();
}

function updateLocalData() {
  LaunchBar.hide();
  const test = signIn();
  if (test != 'success') {
    errorAlertAndSignout(test);
    return;
  }

  let list = LaunchBar.execute(
    op,
    'item',
    'list',
    `--account=${Action.preferences.accountID}`,
    '--format=json',
  );

  // Convert to a Base64 String
  list = list.toBase64Data();
  File.writeData(list, localDataFile);

  LaunchBar.displayNotification({
    title: 'Passwords Action'.localize(),
    string: 'All set. Data is up to date.'.localize(),
  });

  LaunchBar.execute(
    '/usr/bin/afplay',
    '/System/Library/Components/CoreAudio.component/Contents/SharedSupport/SystemSounds/system/acknowledgment_sent.caf',
  );

  return { actionBundleIdentifier: Action.bundleIdentifier };

  // LaunchBar.openURL(
  //   'x-launchbar:select?abbreviation=' + 'Passwords'.localize(),
  // );
}

function signIn() {
  if (!Action.preferences.accountID) {
    return showAccounts();
  }

  const cmd = `${op} signin --account ${Action.preferences.accountID}`;

  return LaunchBar.executeAppleScript(
    `
    try
      set _e to do shell script "${cmd}"
    on error _e
      return _e as string
      tell application "LaunchBar" to activate
    end try
    tell me to "exit"
    return "success"
  `,
  ).trim();
}

function errorAlertAndSignout(test) {
  if (test != '') LaunchBar.alert(test);
  LaunchBar.hide();
  LaunchBar.execute(op, 'signout', '--account=' + Action.preferences.accountID);
}

function updateCLI() {
  LaunchBar.executeAppleScript(`
    tell application "Terminal"
      activate
      do script "op  update"
    end tell
  `);
}

function chooseSecondaryBrowser() {
  // Installed browsers, excluding the default and the currently chosen secondary browser
  const secondaryBrowser = (
    Action.preferences.secondaryBrowser ?? ''
  ).toLowerCase();
  const defaultBrowser = getDefaultBrowser();
  const excluded = [defaultBrowser, secondaryBrowser];

  const safari =
    defaultBrowser == 'com.apple.safari'
      ? []
      : [
          {
            title: 'Safari',
            icon: 'com.apple.Safari',
            action: 'setSecondaryBrowser',
            actionArgument: 'com.apple.Safari',
          },
        ];

  const browsers = File.getDirectoryContents('/Applications/')
    .filter(
      (name) =>
        name.endsWith('.app') &&
        File.exists(`/Applications/${name}/Contents/Info.plist`),
    )
    .map((name) => File.readPlist(`/Applications/${name}/Contents/Info.plist`))
    .filter(
      (plist) =>
        plist.NSUserActivityTypes?.includes('NSUserActivityTypeBrowsingWeb') &&
        !excluded.includes(plist.CFBundleIdentifier.toLowerCase()),
    )
    .map((plist) => ({
      title: plist.CFBundleName,
      icon: plist.CFBundleIdentifier,
      action: 'setSecondaryBrowser',
      actionArgument: plist.CFBundleIdentifier,
    }));

  return [...safari, ...browsers];
}

function getDefaultBrowser() {
  const plist = File.readPlist(
    '~/Library/Preferences/com.apple.LaunchServices/com.apple.launchservices.secure.plist',
  );

  const handler = plist.LSHandlers.find(
    (item) => item.LSHandlerURLScheme == 'http',
  );

  return handler?.LSHandlerRoleAll.toLowerCase() ?? '';
}

function setSecondaryBrowser(bID) {
  Action.preferences.secondaryBrowser = bID;
  return settings();
}

// MARK: ACTION FUNCTIONS

function actions(item) {
  LaunchBar.hide();
  Action.preferences.lastUsedID = item.id;

  const commandKey = LaunchBar.options.commandKey;
  const openDirectly = item.category == 'login' ? !commandKey : commandKey;

  if (item.url && openDirectly) {
    openURL(item);
  } else {
    viewItem(item);
  }
}

function viewItem(item) {
  const urlScheme = `onepassword://view-item/i?a=${Action.preferences.accountID}&v=${item.vaultId}&i=${item.id}`;
  LaunchBar.openURL(urlScheme);

  const test = checkLocked();

  if (test != 'success') {
    errorAlertAndSignout(test);
    LaunchBar.openURL(urlScheme);
    return;
  }
}

function openURL(item) {
  // Make shure Browser is live
  const browser = LaunchBar.options.alternateKey
    ? Action.preferences.secondaryBrowser
    : getDefaultBrowser();

  // Checks if the menu bar item to lock 1P is enabled. So 'true' means 1P is unlocked. If it is false it will try to sign in. The current method is not ideal because it relies on GUI scripting. But it seems currently the only possible way.
  const test = checkLocked(browser);
  if (test != 'success') {
    errorAlertAndSignout(test);
    return;
  }

  // Open and Fill

  // let url = item.url.startsWith('http') ? item.url : `https://${item.url}`;
  // url += `?${getRandomID()}=${item.id}`;

  // LaunchBar.openURL(url, browser);
  LaunchBar.openURL(item.url, browser); // TODO: Investigate why autofill links are not working with 1Password CLI … what is the new mechanism for autofill?

  // updateLocalData();
}

function getRandomID() {
  const characters = 'abcdefghijklmnopqrstuvwxyz0123456789';

  return Array.from(
    { length: 26 },
    () => characters[Math.floor(Math.random() * characters.length)],
  ).join('');
}

function checkLocked(browser) {
  if (!Action.preferences.accountID) {
    return showAccounts();
  }

  const cmd = `${op} signin --account ${Action.preferences.accountID}`;

  return LaunchBar.executeAppleScript(
    `
    tell application "System Events"
      if (name of processes) contains "1Password" then
        try
          tell process "1Password"
            set AXEnabled to value of attribute "AXEnabled" of menu item 5 of menu "1Password" of menu bar item "1Password" of menu bar 1
          end tell
        end try
      else
        set AXEnabled to false
      end if

      if AXEnabled is false then
        try
          set _e to do shell script "${cmd}"
        on error _e
          return _e as string
          tell application "LaunchBar" to activate
        end try
        ${browser ? `tell application id "${browser}" to activate` : ''}
        tell me to "exit"
      end if
    end tell
    return "success"
  `,
  ).trim();
}
