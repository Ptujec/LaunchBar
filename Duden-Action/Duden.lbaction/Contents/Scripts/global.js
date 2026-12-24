/* 
Duden Action for LaunchBar - Global Script
by Christian Bender (@ptujec)
2026-12-24

Copyright see: https://github.com/Ptujec/LaunchBar/blob/master/LICENSE
*/

const BASE_URL = 'https://www.duden.de';
const MAX_TEXT_LENGTH = 70;

function clean(html) {
  return html
    .decodeHTMLEntities()
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\u00ad/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
