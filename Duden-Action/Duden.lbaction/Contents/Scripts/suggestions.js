/* 
Duden Action for LaunchBar - Suggestion Script 
by Christian Bender (@ptujec)
2026-12-24

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/
include('global.js');

function run(argument) {
  if (!argument) return;

  const suggestions = HTTP.getJSON(
    `${BASE_URL}/search_api_autocomplete/dictionary_search?display=page_1&&filter=search_api_fulltext&q=${encodeURI(argument)}&scope=dictionary%27`,
  );

  if (suggestions.error != undefined) {
    LaunchBar.alert(suggestions.error);
    return;
  }

  const seen = new Set();

  return (suggestions.data || [])
    .map((item) => ({
      suggestion: clean(item.build),
      url: BASE_URL + item.value.trim(),
    }))
    .filter(({ suggestion }) => {
      if (seen.has(suggestion)) return false;
      seen.add(suggestion);
      return true;
    })
    .map(({ suggestion, url }) => ({
      title: suggestion,
      icon: 'searchTemplate',
    }));
}
