/*
Recent Soulver Sheets Action for LaunchBar
by Christian Bender (@ptujec)
2026-12-11

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

String.prototype.localizationTable = 'default';

const activeSheetbooksPath = `${LaunchBar.homeDirectory}/Library/Containers/app.soulver.appstore.mac/Data/Library/Application Support/Soulver/active-sheetbooks.json`;

function run() {
  const defaultSheetbookPath = File.exists(activeSheetbooksPath)
    ? File.readJSON(activeSheetbooksPath)?.appstore?.path
    : undefined;

  if (!defaultSheetbookPath || !File.exists(defaultSheetbookPath)) {
    LaunchBar.alert('No Sheetbook Path Found');
    return;
  }

  LaunchBar.log(`\nUsing Sheetbook Path: ${defaultSheetbookPath}`);

  const defaultSheetbookData = File.readJSON(defaultSheetbookPath);

  return (sheets = defaultSheetbookData.store.folders
    .filter((folder) => folder.name !== 'SV_TRASH')
    .flatMap((folder) =>
      folder.sheets.map((sheet) => {
        const date = new Date((sheet.modificationDate + 978307200) * 1000);
        const formattedDate = LaunchBar.formatDate(date, {
          relativeDateFormatting: true,
          timeStyle: 'short',
          dateStyle: 'short',
        });

        const title =
          sheet.preview?.shortPreview
            .split('\n')[0]
            .replace(/^#\s*/, '')
            .replace(/:$/, '') || 'Empty'.localize();

        badge =
          defaultSheetbookData.store.folders.length > 2
            ? folder.name === 'SV_GENERAL'
              ? 'General'.localize()
              : folder.name
            : undefined;

        return {
          title,
          subtitle: formattedDate,
          badge,
          alwaysShowsSubtitle: true,
          icon: 'sheetIcon',
          action: 'open',
          actionArgument: sheet.uniqueIdentifier,
          actionRunsInBackground: true,
          date: sheet.modificationDate,
        };
      }),
    )
    .sort((a, b) => b.date - a.date));
}

function open(id) {
  LaunchBar.hide();
  LaunchBar.openURL(`x-soulver://x-callback-url/open?&id=${id}`);
}
