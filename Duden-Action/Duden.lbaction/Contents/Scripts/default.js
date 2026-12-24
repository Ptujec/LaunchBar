/* 
Duden Action for LaunchBar
by Christian Bender (@ptujec)
2022-12-31

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

include('global.js');

function run(argument) {
  if (!argument || argument.trim() === '') {
    LaunchBar.openURL(BASE_URL);
    return;
  }

  const url = BASE_URL + '/suchen/dudenonline/' + argument.trim(); // https://www.duden.de/suchen/dudenonline/Hausfriedensbruch

  const response = HTTP.loadRequest(url, {
    timeout: 5.0,
    method: 'GET',
    resultType: 'text',
  });

  // File.writeJSON(response, `${Action.supportPath}/test.json`);
  // const response = File.readJSON(`${Action.supportPath}/test.json`);

  if (response.error != undefined) {
    LaunchBar.alert(response.error);
    return;
  }

  const sections =
    (response.data || '').match(
      /<section class="vignette">[\s\S]*?<\/section>/g,
    ) || [];

  if (sections.length == 0) {
    return [
      {
        title: 'Open search results on duden.de',
        icon: 'dTemplate',
        url,
      },
    ];
  }

  const results = sections.map((section) => {
    const link = section.match(/<a class="vignette__label" href="(.*)">/)[1];

    const title = extract(
      section,
      /<h2 class="vignette__title">([\s\S]*?)<\/h2>/,
    ).replace('österreichisch auch', 'ö.a.');

    const snippet = extract(
      section,
      /<p class="vignette__snippet">([\s\S]*?)<\/p>/,
    ).replace(/, oder/g, ' /');

    const label = link
      .replace('/rechtschreibung/', '')
      .split('_')
      .filter((word) => !title.includes(word))
      .join(' ');

    return {
      title: title,
      subtitle: snippet,
      alwaysShowsSubtitle: true,
      label: label,
      icon: 'dTemplate',
      action: 'showEntry',
      actionArgument: BASE_URL + link,
      actionReturnsItems: true,
    };
  });

  // Hide labels unless several results share the same title
  results.forEach((item) => {
    const hits = results.filter((other) => other.title == item.title).length;
    if (hits < 2) item.label = '';
  });

  return results;
}

function showEntry(url) {
  if (LaunchBar.options.commandKey) {
    LaunchBar.hide();
    LaunchBar.openURL(url);
    return;
  }

  const response = HTTP.loadRequest(url, {
    timeout: 5.0,
    method: 'GET',
    resultType: 'text',
  });

  if (response.error != undefined) {
    LaunchBar.alert(response.error);
    return;
  }

  const section = meaningsSection(response.data || '');
  const numbered = [
    ...section.matchAll(
      /<li class="enumeration__(?:sub-)?item" id="Bedeutung-([^"]+)">\s*<div class="enumeration__text">([\s\S]*?)<\/div>/g,
    ),
  ].map(([, number, text]) => ({
    prefix: `${number}. `,
    text: text,
    anchor: `#Bedeutung-${number}`,
  }));

  // Single-meaning entries have no numbered list, only a plain paragraph
  const plain = [...section.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(
    ([, text]) => ({
      prefix: '',
      text: text,
      anchor: '',
    }),
  );

  return (numbered.length > 0 ? numbered : plain)
    .filter(({ text }) => clean(text) != '')
    .map(({ text, anchor }, index) => ({
      title: clean(text),
      icon: `symbol:${index + 1}.circle`, // 'symbol:1.circle'
      action: 'openWebEntry',
      actionArgument: url + anchor,
      actionRunsInBackground: true,
    }));
}

function meaningsSection(html) {
  const start = html.search(/<div class="division "\s+id="bedeutung/);
  if (start == -1) return '';
  const end = html.indexOf('<div class="division ', start + 1);
  return html.slice(start, end == -1 ? undefined : end);
}

function extract(html, pattern) {
  const match = html.match(pattern);
  return match ? clean(match[1]) : '';
}

function openWebEntry(url) {
  LaunchBar.hide();
  LaunchBar.openURL(url);
}
